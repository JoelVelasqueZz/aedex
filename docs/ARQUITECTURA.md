# AEDEX (antes VectorTrack El Oro)

Vigilancia del dengue con NFC, IA y microservicios: arquitectura con enfoque NoSQL

> Este documento corrige y amplía al PDF original: el dueño de los datos de `epi-service` e `inspection-service` (secciones 3 a 6), el índice `2dsphere` de `trampas` (sección 5), los estados de los objetos de campo y los streams de eventos de tag-service (secciones 4 y 6), y el comportamiento de inspection-service y de la app de campo (secciones 5, 6 y 8).

## 1. La idea en breve

Cada ovitrampa, punto crítico o vivienda intervenida tiene una etiqueta NFC (con QR de respaldo). El técnico la escanea con la app móvil, registra la inspección y el sistema la valida por firma y ubicación GPS. El panel web muestra el estado en el mapa y un modelo de IA, entrenado con datos reales del MSP y del clima, pronostica los casos semanales. Cada trampa es un UUID: NFC, QR y selección manual son solo canales para leer ese UUID.

Este proyecto se presenta junto con la materia de bases de datos no estructuradas, por eso MongoDB y Redis son el núcleo de los datos y PostgreSQL queda para los maestros relacionales.

## 2. Cómo se conecta todo

```text
   App móvil (Ionic + Angular)          Panel web (Angular)
      Técnico / ciudadano                Supervisor / admin
               |                                 |
               +----------------+----------------+
                                | HTTPS + WebSocket
                         +------v------+
                         | API Gateway |  JWT, rutas, límites
                         +------+------+
                                |
   +-----------+-----------+----+------+------------+---------------+
   |           |           |           |            |               |
 auth-       tag-     inspection-    epi-          ml-        notification-
 service    service     service     service      service         service
 (Java)     (Node)      (Node)      (Java)       (Python)        (Node)
   |           |           |           |            |               |
Postgres    Postgres    MongoDB     MongoDB      MongoDB          Redis
            +PostGIS    +GridFS
   \______ bus de eventos: Redis Streams (consumer groups) ______/
```

### Flujo de una inspección

- El técnico escanea la etiqueta. La app lee el UUID y la firma y captura GPS y hora. Sin señal, guarda en el teléfono y sincroniza después.
- El gateway valida el JWT y enruta a **inspection-service**, que confirma con **tag-service** que la firma es válida y comprueba la geocerca en MongoDB.
- Guarda el documento en MongoDB (foto en GridFS) y publica `inspection.created` en un Redis Stream.
- **epi-service** recalcula indicadores con un aggregation pipeline. **ml-service** actualiza el riesgo. Redis actualiza el ranking y avisa al panel por Pub/Sub y WebSocket.

## 3. Microservicios y lenguajes

Varios lenguajes a propósito: cada uno se usa donde encaja mejor.

| Servicio | Lenguaje y framework | Responsabilidad | Datos |
|---|---|---|---|
| auth-service | **Java** + Spring Boot, Spring Security | Login, JWT, refresh tokens, roles (técnico, supervisor, admin, ciudadano). | PostgreSQL, sesiones en Redis |
| tag-service | **Node.js** + NestJS (TypeScript) | Alta y asignación de etiquetas NFC/QR, firma HMAC, publica tag.registered y zona.updated. | PostgreSQL + PostGIS |
| inspection-service | **Node.js** + NestJS | Recibe inspecciones y la sincronización offline, valida geocerca, guarda fotos, publica eventos. | MongoDB + GridFS |
| datos-service | **Go** (`net/http`) | Ingesta de fuentes públicas: casos semanales de dengue por provincia, clima e índice de El Niño. | MongoDB (`vectortrack_datos`) |
| epi-service | **Java** + Spring Boot, Spring Data MongoDB | Indicadores agregados de las inspecciones por zona con aggregation pipelines. | MongoDB |
| ml-service | **Python** + FastAPI, scikit-learn, PyMongo | Pronóstico, anomalías, reentrenamiento y versionado de modelos. | MongoDB + archivos joblib |
| notification-service | **Node.js** + NestJS | Alertas en tiempo real (Pub/Sub y WebSocket) y notificaciones push. | Redis |

### La IP del cliente: Caddy → gateway → ms3

El límite de reportes por IP (inspection-service, `ms3`) necesita la IP real. Cada intermediario añade **al final** de `X-Forwarded-For` la IP que él ve, y `ms3` cuenta desde el final tantos saltos como diga `TRUST_PROXY_HOPS`. Lo que quede por delante lo escribió el cliente y se ignora.

| Entorno | Camino | `X-Forwarded-For` que llega a ms3 | `TRUST_PROXY_HOPS` |
|---|---|---|---|
| Desarrollo | cliente → gateway → ms3 | cliente | 1 (por defecto) |
| Producción | cliente → Caddy (HTTPS) → gateway → ms3 | cliente, Caddy | **2** |

- El número debe ser exactamente el de proxies que hay. De más, el cliente puede inventar su IP; de menos, todos comparten la IP de un proxy.
- En producción solo Caddy queda expuesto: quien alcance el gateway o `ms3` directamente puede falsificar la cabecera.
- En producción, además, `REPORTES_LIMITE_IP_DIA=30`.
- **Pendiente:** el límite de peticiones del propio gateway todavía usa la IP de la conexión, así que detrás de Caddy sería común a todos.

### Cómo se comunican

| Tipo | Mecanismo | Cuándo se usa |
|---|---|---|
| Síncrona | HTTP/REST (OpenAPI) | Cuando se necesita respuesta inmediata, por ejemplo validar una etiqueta. |
| Asíncrona | Redis Streams con consumer groups | inspection.created, tag.registered, zona.updated, datos.updated, forecast.updated, alert.raised. |
| Tiempo real | Redis Pub/Sub + WebSocket | Alertas y cambios de estado hacia el panel web. |

### Por qué cada lenguaje

- **Java + Spring Boot** en autenticación y epidemiología: seguridad madura y lógica de negocio estricta.
- **Node.js + NestJS** en captura y tiempo real: muchas peticiones pequeñas, WebSockets y el mismo TypeScript de las apps Angular.
- **Python + FastAPI** en IA: todo el ecosistema de datos y ML vive ahí.
- **Go** en la ingesta de datos: un binario pequeño para descargar, convertir y servir archivos grandes.

## 4. Reparto de datos entre bases

Cada servicio es dueño de sus datos: ningún servicio lee la base de otro, solo le pregunta por su API o escucha sus eventos.

| Base | Rol | Qué guarda |
|---|---|---|
| MongoDB | Núcleo de datos operativos y analíticos | Inspecciones, fotos (GridFS), series de tiempo (conteos, casos, clima), predicciones, auditoría y modelos de lectura (trampas en inspection-service, zonas en epi-service). |
| Redis | Tiempo real y velocidad | Eventos, caché, rankings, búsqueda geográfica rápida, sesiones, límites de peticiones. |
| PostgreSQL + PostGIS | Maestros relacionales | Usuarios y roles, zonas, objetos de campo y etiquetas (datos de referencia, pocos y estables). |

### Modelo relacional mínimo (PostgreSQL)

```text
usuario(id, nombre, rol, zona_id, activo)
zona(id, nombre, parroquia, geom)                    -- polígono PostGIS
objeto_campo(id UUID, tipo, nombre, zona_id,         -- OVITRAMPA | PUNTO_CRITICO | VIVIENDA
             ubicacion geom, estado)                 -- estado: ACTIVO | INACTIVO | RETIRADO
etiqueta(id, objeto_id, canal, uid_fisico,           -- canal: NFC | QR
         firma, bloqueada, activa)
Relaciones:  zona 1-N objeto_campo 1-N etiqueta
```

### Cómo se enlazan sin compartir base

- tag-service publica `tag.registered` (con `objeto_id`, `nombre`, `tipo` [`OVITRAMPA`, `PUNTO_CRITICO` o `VIVIENDA`], `estado`, el `zona_id` de la trampa y su ubicación) cuando crea o cambia una trampa. inspection-service lo consume y mantiene en MongoDB un **modelo de lectura** (colección `trampas`, que guarda `nombre`, `tipo`, `estado` y `zona_id`) con ubicación en formato GeoJSON, para consultar sin llamar a PostgreSQL; el `nombre` permite mostrar la ruta del día sin llamar a tag-service (los eventos anteriores a este campo se aceptan sin él, y un `PATCH` del objeto lo completa).
- La inspección guarda solo el `objeto_id` (UUID), la zona (tomada de la trampa) y el id del técnico, en un documento autosuficiente.
- epi-service no lee las inspecciones de otro servicio: escucha `inspection.created` (con `objeto_id`, `zona_id`, `tipo`, `huevos` y `timestamp`) y agrega sobre su propia colección `conteos_huevos`.
- tag-service publica `zona.updated` (con `zona_id`, `nombre`, `parroquia` y `geom` en GeoJSON) al crear o cambiar una zona; epi-service lo consume y mantiene su propia copia de lectura de `zonas`.
- `tag.registered` va en el stream `eventos:tags` y `zona.updated` en `eventos:zonas`. Un objeto no se borra: pasa a estado `RETIRADO`.

### Dueño de cada colección

| Servicio | Colecciones de MongoDB |
|---|---|
| inspection-service | `inspecciones`, `trampas`, `auditoria`, `reportes_ciudadanos`, `fs.files` / `fs.chunks`, `fotos_reportes.files` / `.chunks` |
| datos-service (base `vectortrack_datos`) | `casos_semanales`, `clima_semanal`, `enos_mensual`, `provincias`, `fuentes`, `ingestas` |
| epi-service | `conteos_huevos`, `zonas` (su copia de lectura) |
| ml-service | `predicciones`, `modelos`, `backtests` (base `vectortrack_ml`) |

Las series epidemiológicas y de clima son de datos-service: ml-service las lee **solo por su API** y se entera de los cambios por `datos.updated`. Las fuentes, licencias y límites están en [fase5/FUENTES.md](fase5/FUENTES.md). Solo se guardan agregados por provincia o cantón, ningún dato personal.

Aparte, inspection-service es dueño de la base `vectortrack_geolab` (`barrios`, `viviendas`, `ovitrampas`, `focos`): un laboratorio geográfico con datos **simulados** para las evidencias de índices y consultas 2dsphere. No alimenta la operación ni se comparte con otros servicios.

Dos términos parecidos que no son lo mismo: en las **alertas**, una ovitrampa *positiva* es una inspección con huevos; en el **mapa** del panel, una ovitrampa *con focos* es una ovitrampa de la geobase simulada con al menos un foco en el periodo filtrado. El mapa nunca las llama «positivas».

## 5. MongoDB a fondo

### Colecciones

| Colección | Tipo | Contenido y decisión de modelado |
|---|---|---|
| inspecciones | Normal | Un documento por visita. El formulario va **embebido** (se lee siempre junto) y el objeto se **referencia** por UUID. |
| trampas | Normal (lectura) | Copia de lectura en inspection-service, con `nombre`, `tipo`, `estado`, `zona_id` y GeoJSON para consultas geográficas. Se actualiza con `tag.registered`. |
| zonas | Normal (lectura) | Copia de lectura en epi-service. Se actualiza con `zona.updated`. |
| conteos_huevos | Time-series | Un punto por inspección de ovitrampa: trampa y zona como metadatos; huevos, `inspeccion_id`, semana epidemiológica y `origen` (`SIMULADO` o `CAMPO`) como medidas. Sin técnico. No admite índice único ni se corrige: se conserva la primera lectura de cada inspección. |
| casos_semanales, clima_semanal | Normal, índice único compuesto | En datos-service. No son time-series porque la ingesta repite las mismas semanas y necesita upsert por (provincia, año, semana, fuente). |
| enos_mensual, fuentes, ingestas | Normal | Índice ONI de NOAA; licencia y cita de cada fuente; bitácora de cada ingesta con su checksum. |
| predicciones | Normal | Pronósticos por zona y horizonte, con la versión del modelo. |
| auditoria | Normal + TTL | Acciones relevantes; se borran solas a los 90 días. |
| fs.files / fs.chunks | GridFS | Fotos de inspección. |
| reportes_ciudadanos | Normal (2dsphere) | Avisos de criaderos hechos por ciudadanos: `tipo_criadero` (lista cerrada), punto **redondeado a ~100 m**, `usuario_id` sin nombre ni correo, `simulado: true` mientras haya datos de prueba. No son inspecciones y no entran en los indicadores. |
| fotos_reportes.files / .chunks | GridFS | Foto opcional del reporte, re-codificada sin metadatos (sin EXIF ni GPS). |

### Documento de inspección

```javascript
{
  "objeto_id": "uuid-de-la-trampa",  "tipo": "OVITRAMPA",
  "zona_id": "z-machala-centro",     "tecnico_id": 12,
  "canal": "NFC",  "timestamp": ISODate("2026-12-14T14:42:00Z"),
  "gps": { "type": "Point", "coordinates": [-79.9554, -3.2581] },
  "validacion": { "firma_ok": true, "manual": false, "en_geocerca": true, "distancia_m": 4, "precision_gps_m": 8 },
  "formulario": { "estado": "CON_AGUA", "huevos": 37, "paleta_cambiada": true },
  "fotos": [ ObjectId("...") ],  "sincronizado": true,
  "capturada_offline": false,        "recibido_en": ISODate("2026-12-14T14:42:03Z")
}
```

- El `_id` es un UUID que genera el teléfono: reenviar la misma inspección devuelve 200 con la guardada (201 la primera vez) y no duplica.
- `sincronizado` significa **evento publicado** (outbox): se inserta en `false` y pasa a `true` cuando `inspection.created` está en el stream. No indica si el teléfono envió la inspección; para eso está `capturada_offline`. La entrega es al menos una vez, así que los consumidores deduplican por `inspeccion_id`.
- Canal `MANUAL` (último recurso, elegir la trampa de la ruta): no lleva firma (`firma_ok: false`, `manual: true`), pero exige la geocerca.

### Validación al registrar

| Respuesta | Motivo |
|---|---|
| 201 / 200 | Inspección nueva / reenvío del mismo `id`. |
| 400 | Datos o fotos inválidos, o más de 4 fotos. Cada foto se comprueba por sus primeros bytes, que deben coincidir con el tipo declarado. |
| 403 | Firma de etiqueta inválida, o rol sin permiso. |
| 409 | Trampa desconocida o no `ACTIVO`; `id` de otro técnico. |
| 413 | Alguna foto de más de 5 MB. |
| 422 | Fuera de la geocerca (`GEOCERCA_METROS`, 30), hora futura (más de 5 min) o más vieja que `MAX_DIAS_OFFLINE` (7 días). |
| 503 | tag-service no responde: la app reintenta. |

Las altas y los rechazos se anotan en `auditoria`, salvo los 401/403 del token o del rol y el 413.

### Índices

```javascript
db.inspecciones.createIndex({ gps: "2dsphere" })                      // geocerca y cercanía
db.inspecciones.createIndex({ objeto_id: 1, timestamp: -1 })          // historial de una trampa
db.inspecciones.createIndex({ zona_id: 1, timestamp: -1 })            // indicadores por zona
db.inspecciones.createIndex({ tecnico_id: 1, timestamp: -1 })         // historial propio y «Mis números»
db.inspecciones.createIndex({ timestamp: -1 },
  { partialFilterExpression: { sincronizado: false } })               // pendientes de sincronizar
db.trampas.createIndex({ ubicacion: "2dsphere" })                     // para $near en trampas cercanas
db.auditoria.createIndex({ creado_en: 1 }, { expireAfterSeconds: 7776000 })   // TTL 90 días
```

Se mide cada índice con `explain("executionStats")` antes y después, y se anota el cambio (documentos examinados y tiempo).

### Consultas y pipelines clave

```javascript
// Trampas a 30 m de la posición del técnico (geocerca)
db.trampas.find({ ubicacion: { $near: {
  $geometry: { type: "Point", coordinates: [-79.9554, -3.2581] },
  $maxDistance: 30 } } })

// Indicadores por zona y semana epidemiológica (domingo a sábado, hora de Ecuador).
// Primero una fila por ovitrampa, para que dos visitas no cuenten dos ovitrampas
db.conteos_huevos.aggregate([
  { $match: { "meta.zona_id": { $in: ["z-demo"] },
              timestamp: { $gte: ISODate("2026-12-13T05:00:00Z"), $lt: ISODate("2026-12-20T05:00:00Z") } } },
  { $group: { _id: { zona: "$meta.zona_id", semana: "$semana", objeto: "$meta.objeto_id" },
              huevos: { $sum: "$huevos" } } },
  { $group: { _id: { zona: "$_id.zona", semana: "$_id.semana" },
              leidas:    { $sum: 1 },
              positivas: { $sum: { $cond: [{ $gt: ["$huevos", 0] }, 1, 0] } },
              huevos:    { $sum: "$huevos" } } },
  { $lookup: { from: "zonas", localField: "_id.zona", foreignField: "_id", as: "zona" } }
], { hint: "zona_fecha" })

// Actualizar sin reemplazar el documento
db.inspecciones.updateOne({ _id: id },
  { $set: { "formulario.estado": "SECA" }, $push: { fotos: fotoId } })
```

### Validación de esquema y time-series

```javascript
db.createCollection("inspecciones", { validator: { $jsonSchema: {
  bsonType: "object",
  required: ["objeto_id", "tecnico_id", "timestamp", "gps", "formulario"],
  properties: {
    canal: { enum: ["NFC", "QR", "MANUAL"] },
    formulario: { bsonType: "object",
                  properties: { huevos: { bsonType: "int", minimum: 0 } } } } } } })

db.createCollection("conteos_huevos", { timeseries: {
  timeField: "timestamp", metaField: "meta", granularity: "hours" } })
```

### Replica set y change streams

- **Replica set de 3 nodos** en docker-compose (`--replSet rs0`): alta disponibilidad, elección de primario y lecturas de respaldo. Se demuestra apagando el primario y viendo que el sistema sigue.
- **Change streams** (requieren replica set): inspection-service reacciona a cada inserción con `watch([{ $match: { operationType: "insert" } }])` para publicar el evento. Un barrido sobre el índice parcial `sincronizado: false` recoge lo que quedó sin publicar (por ejemplo, tras un reinicio).
- **Sharding y transacciones:** se explican y se justifican en el informe, sin implementarlos.

## 6. Redis a fondo

| Clave o estructura | Tipo | Uso |
|---|---|---|
| `sesion:{userId}` | Hash + TTL | Sesión y datos del usuario conectado. |
| `ruta:{tecnicoId}:{fecha}` | Lista | Trampas pendientes del día para el técnico. |
| `cache:indicadores:{zona}:{semana}` | String JSON + TTL | Indicadores del panel. Se invalidan al llegar una inspección nueva. |
| `ranking:riesgo` | Sorted set | Zonas ordenadas por riesgo en tiempo real. |
| `geo:trampas` | Geo | Trampas más cercanas al técnico, de forma instantánea. |
| `eventos:inspecciones` | Stream + consumer groups | Bus de eventos entre servicios, con reintentos y confirmaciones. |
| `eventos:tags` | Stream + consumer groups | `tag.registered`, publicado por tag-service y consumido por inspection-service. |
| `eventos:tags:dlq` | Stream | Eventos de `eventos:tags` que inspection-service no pudo procesar tras 5 entregas (antes se reclaman con `XAUTOCLAIM`). |
| `eventos:zonas` | Stream + consumer groups | `zona.updated`, publicado por tag-service y consumido por epi-service. |
| `eventos:inspecciones:dlq:epi`, `eventos:zonas:dlq` | Stream | Eventos que epi-service no pudo procesar tras 5 entregas. |
| `eventos:datos` | Stream + consumer groups | `datos.updated` (fuente, provincias, periodo), publicado por datos-service al terminar una ingesta con cambios; lo consume ml-service para reentrenar. |
| `eventos:pronosticos` | Stream | `forecast.updated` (versión del modelo, periodo), publicado por ml-service al activar un modelo. |
| `alertas` | Pub/Sub | Empuje de alertas hacia el WebSocket. |
| `ratelimit:{ip}` | String + expiración | Límite de peticiones en el gateway. |
| `reportes:u:{usuarioId}:{fecha}`, `reportes:ip:{ip}:{fecha}` | String + expiración (script Lua) | Reportes ciudadanos del día (hora de Ecuador) por usuario (10) y por IP (30). Los dos se comprueban y consumen en un solo `EVAL`. |
| `cumplimiento:{fecha}` | Bitmap | Qué técnicos completaron su ruta (un bit por técnico). |
| `activos:{semana}` | HyperLogLog | Conteo aproximado de técnicos activos únicos. |

### Comandos de referencia

```redis
SET cache:indicadores:machala-centro:2026-50 "{...}" EX 300
ZADD ranking:riesgo 0.82 "machala-centro"
ZREVRANGE ranking:riesgo 0 4 WITHSCORES
GEOADD geo:trampas -79.9554 -3.2581 "uuid-trampa"
GEOSEARCH geo:trampas FROMLONLAT -79.9554 -3.2581 BYRADIUS 200 m ASC

XADD eventos:inspecciones * objeto_id uuid zona_id z-machala-centro tipo OVITRAMPA huevos 37 timestamp 2026-12-14T14:42:00Z
XGROUP CREATE eventos:inspecciones epi-service $ MKSTREAM
XREADGROUP GROUP epi-service worker1 COUNT 10 BLOCK 5000 STREAMS eventos:inspecciones >
XACK eventos:inspecciones epi-service <id>

SETBIT cumplimiento:2026-12-14 12 1                  BITCOUNT cumplimiento:2026-12-14
PFADD activos:2026-50 12                             PFCOUNT activos:2026-50
```

### Persistencia

- AOF con `appendfsync everysec` más instantáneas RDB. Se prueba reiniciando el contenedor y verificando que el stream y el ranking siguen.
- Los consumer groups permiten que, si un servicio cae, los eventos pendientes se reprocesen al volver (comando `XPENDING`).

## 7. Cobertura NoSQL y evidencias

Cada característica se usa donde el dato lo pide, y cada una deja una evidencia para entregar en la materia.

| Característica | Dónde se usa | Evidencia |
|---|---|---|
| Modelado embebido vs referenciado | inspecciones | Diagrama de colecciones y justificación. |
| CRUD con operadores | Registrar y corregir inspecciones | Consultas ejecutadas con resultados. |
| Índices simples, compuestos, parciales, TTL | inspecciones, auditoria | explain() antes y después. |
| Índice 2dsphere y consultas geográficas | Geocerca, trampas cercanas | Consulta con resultado y mapa. |
| Aggregation pipeline | Indicadores por zona, ranking | Pipeline comentado etapa por etapa. |
| Validación de esquema | inspecciones | Intento de inserción inválida rechazada. |
| Time-series | conteos_huevos | Consultas por rango de fechas. |
| GridFS y change streams | Fotos y publicación de eventos | Subida de foto y evento disparado. |
| Replica set | docker-compose de 3 nodos | Prueba de caída del primario. |
| Estructuras de Redis (hash, lista, sorted set, geo) | Sesiones, ruta, ranking, cercanía | Comandos con resultados. |
| Caché con TTL | Indicadores del panel | Tiempos con y sin caché. |
| Streams, consumer groups, Pub/Sub | Eventos y alertas | Mensaje enviado, confirmado y reprocesado. |
| Bitmaps, HyperLogLog, rate limiting | Cumplimiento, activos, gateway, reportes ciudadanos (Lua atómico) | Resultados de cada comando. |
| Persistencia AOF y RDB | Contenedor Redis | Reinicio sin pérdida de datos. |

Medición recomendada: una tabla comparativa con tiempos de la misma consulta con y sin índice, con y sin caché, y tiempo de recuperación tras la caída del primario.

## 8. NFC, IA y aplicaciones

- **NFC:** etiqueta NTAG213/215 con NDEF (URL corta con UUID y firma HMAC), bloqueada en solo lectura. El backend valida firma, geocerca (GPS a unos 30 m) y marca de tiempo. El QR usa el mismo contenido y sirve de respaldo.
- **Plan de 5 etiquetas:** 2 ovitrampas, 1 punto crítico, 1 vivienda y 1 de pruebas (sin bloquear hasta el final).
- **IA:** pronóstico semanal a 1 a 4 semanas (Gradient Boosting o Random Forest con rezagos de casos, lluvia y temperatura) y detección de anomalías, entrenados con datos reales del MSP, OpenDengue e INAMHI/CHIRPS. Validación temporal y MAE/RMSE frente a una línea base. Los datos de inspección simulados se declaran como tales.
- **Móvil:** Ionic + Angular + Capacitor, con ruta del día, escaneo NFC/QR, formularios, fotos y modo offline.
- **Riesgo y roles:** el nivel por provincia sale de la tasa por 100 000 frenada por el canal endémico, y la tendencia va aparte ([FICHA_MODELO.md](../servicios/ms7-ml/FICHA_MODELO.md)). El gateway reserva `/api/datos` y `/api/ml` a SUPERVISOR y ADMIN; el ciudadano solo llega a `/api/datos/situacion/ciudadano`.
- **Web:** Angular + Leaflet, con mapa de trampas, curva epidémica con pronóstico, alertas y gestión de etiquetas. El mapa base es de Stadia Maps; condiciones, privacidad y lo que falta para publicar con dominio propio (fase 6) están en [MAPA.md](MAPA.md).

### App de campo

1. Login contra auth-service; solo entran `TECNICO`, `SUPERVISOR` y `ADMIN`.
2. Ruta del día: trampas activas por zona (`GET /api/trampas`), guardadas en el teléfono para trabajar sin señal.
3. Lectura de la etiqueta detrás de la interfaz `CanalLectura`: QR (cámara o URL pegada) y NFC (preparado, sin conectar); como último recurso, `MANUAL` desde la ruta.
4. Formulario (`CON_AGUA` o `SECA`, huevos, observaciones), hasta 4 fotos y GPS; el formulario a medias se guarda solo como borrador. Al confirmar el envío, la inspección pasa por una cola en IndexedDB con su UUID.
5. Se envía al confirmar, al volver la red o a mano (solo a mano con «Envío automático» apagado). Un rechazo (400, 403, 409, 413 o 422) queda en «Enviar» con su motivo y se puede corregir; los errores de red y 5xx se reintentan con espera creciente.

En el navegador la app llega a las API por el proxy del servidor de desarrollo, que no reenvía cookies; en Android usa `CapacitorHttp`. En un navegador de escritorio se dibuja dentro de un marco de teléfono (solo apariencia).

## 9. Tecnologías que se pueden sumar

| Tecnología | Qué aporta | Cuándo conviene |
|---|---|---|
| GitHub Actions, JUnit, Jest, pytest | Compilar y probar cada cambio. | Al tener 2 o 3 servicios. |
| Prometheus + Grafana | Salud, latencia y errores de cada servicio. | Con todos los servicios arriba. |
| OpenAPI / Swagger | Contratos de API visibles. | Desde el primer endpoint. |
| RabbitMQ o Kafka | Mensajería más robusta que Redis Streams. | Para mostrar mensajería avanzada. |
| Keycloak | Login centralizado y OAuth2. | Si quieren un SSO real. |
| Go o Kotlin (servicio extra) | Un cuarto lenguaje, por ejemplo para reportes. | Si quieren más variedad. |
| Kubernetes (k3s) y un VPS | Escalado y puesta en línea. | Al final, como mejora. |
| MLflow, modelos de imágenes | Experimentos y clasificación de fotos de criaderos. | Fase 2 de IA. |

### Orden de construcción

| Fase | Contenido |
|---|---|
| 1 | Repositorio y docker-compose con MongoDB (replica set), Redis (persistente) y PostgreSQL. auth-service (Java). Login de punta a punta. |
| 2 | tag-service e inspection-service (Node) con QR. Colecciones, validación de esquema e índices. Formulario móvil y modo offline. |
| 3 | Datos reales (datos-service, Go) y ml-service (Python). Pronóstico con línea base. |
| 4 | epi-service (Java) con aggregation pipelines, eventos con Redis Streams y panel web con mapa y pronóstico. |
| 5 | NFC real, firma HMAC, geocerca, GridFS, change streams y notificaciones en tiempo real. |
| 6 | Mediciones NoSQL (explain, caché, replica set), observabilidad, CI y documentación. |

Las cifras epidemiológicas citadas por prensa local conviene contrastarlas con la gaceta del MSP antes de la defensa.
