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
                                | HTTPS (alertas en vivo: SSE)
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

- Una ovitrampa nueva se instala en el primer escaneo (ver [Instalación por QR](#instalación-de-ovitrampas-por-qr)). Desde entonces, el técnico escanea la etiqueta. La app lee el UUID y la firma y captura GPS y hora. Sin señal, guarda en el teléfono y sincroniza después.
- El gateway valida el JWT y enruta a **inspection-service**, que confirma con **tag-service** que la firma es válida y comprueba la geocerca en MongoDB.
- Guarda el documento en MongoDB (foto en GridFS) y publica `inspection.created` en un Redis Stream.
- **epi-service** guarda la lectura, recalcula la zona y actualiza el ranking en Redis. inspection-service marca la ovitrampa como visitada en la semana. **notification-service** genera la alerta y la empuja al panel por Pub/Sub y SSE. (ml-service no lee inspecciones: se reentrena cuando datos-service publica casos nuevos.)

## 3. Microservicios y lenguajes

Varios lenguajes a propósito: cada uno se usa donde encaja mejor.

| Servicio | Lenguaje y framework | Responsabilidad | Datos |
|---|---|---|---|
| auth-service | **Java** + Spring Boot, Spring Security | Login (correo y contraseña, o Google), verificación en dos pasos de supervisión y administración, JWT y roles (técnico, supervisor, admin, ciudadano). Tokens de refresco: no implementados (Fase 4c). | PostgreSQL |
| tag-service | **Node.js** + NestJS (TypeScript) | Alta y asignación de etiquetas NFC/QR, firma HMAC, publica tag.registered y zona.updated. | PostgreSQL + PostGIS |
| inspection-service | **Node.js** + NestJS | Recibe inspecciones y la sincronización offline, valida geocerca, guarda fotos, publica eventos. | MongoDB + GridFS |
| datos-service | **Go** (`net/http`) | Ingesta de fuentes públicas: casos semanales de dengue por provincia, clima e índice de El Niño. | MongoDB (`vectortrack_datos`) |
| epi-service | **Java** + Spring Boot, Spring Data MongoDB | Indicadores agregados de las inspecciones por zona con aggregation pipelines. | MongoDB |
| ml-service | **Python** + FastAPI, scikit-learn, PyMongo | Pronóstico, anomalías, reentrenamiento y versionado de modelos. | MongoDB + archivos joblib |
| notification-service | **Node.js** + NestJS | Alertas en tiempo real (Pub/Sub y SSE). Notificaciones push: no implementadas. | Redis y MongoDB |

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
| Tiempo real | Redis Pub/Sub + SSE | Alertas y cambios de estado hacia el panel web. |

### Por qué cada lenguaje

- **Java + Spring Boot** en autenticación y epidemiología: seguridad madura y lógica de negocio estricta.
- **Node.js + NestJS** en captura y tiempo real: muchas peticiones pequeñas, conexiones largas (SSE) y el mismo TypeScript de las apps Angular.
- **Python + FastAPI** en IA: todo el ecosistema de datos y ML vive ahí.
- **Go** en la ingesta de datos: un binario pequeño para descargar, convertir y servir archivos grandes.

## 4. Reparto de datos entre bases

Cada servicio es dueño de sus datos: ningún servicio lee la base de otro, solo le pregunta por su API o escucha sus eventos.

| Base | Rol | Qué guarda |
|---|---|---|
| MongoDB | Núcleo de datos operativos y analíticos | Inspecciones, fotos (GridFS), series de tiempo (conteos, casos, clima), predicciones, auditoría y modelos de lectura (trampas en inspection-service, zonas en epi-service). |
| Redis | Tiempo real y velocidad | Eventos, caché, ranking, cobertura, conteo de ciudadanos distintos y límites de peticiones (sección 6). |
| PostgreSQL + PostGIS | Maestros relacionales | Usuarios y roles, zonas, objetos de campo y etiquetas (datos de referencia, pocos y estables). |

### Modelo relacional mínimo (PostgreSQL)

```text
usuario(id, nombre, rol, zona_id, activo, google_sub)
segundo_factor(usuario_id, secreto cifrado, ultimo_paso, activado_en)   -- solo si está activo
segundo_factor_codigo(usuario_id, hash, usado_en)     -- códigos de recuperación
segundo_factor_registro(usuario_id, actor_id, evento, en)   -- 90 días
zona(id, nombre, parroquia, geom)                    -- polígono PostGIS
objeto_campo(id UUID, tipo, nombre, zona_id,         -- OVITRAMPA | PUNTO_CRITICO | VIVIENDA
             ubicacion geom, estado,                 -- estado: SIN_INSTALAR | ACTIVO | INACTIVO | RETIRADO
             instalado_en, lote_qr_id)               -- sin ubicación ni zona mientras SIN_INSTALAR
lote_qr(id, cantidad, nota, creado_por, creado_en)   -- tanda de etiquetas impresas
movimiento_objeto(id, objeto_id, tipo,               -- INSTALACION | REUBICACION | RETIRO
             ubicacion_anterior, ubicacion, precision_m, usuario_id, capturado_en, …)
etiqueta(id, objeto_id, canal, uid_fisico,           -- canal: NFC | QR
         firma, bloqueada, activa)
Relaciones:  zona 1-N objeto_campo 1-N etiqueta
```

**Zonas cantonales de respaldo.** Los 14 cantones de El Oro están también como zonas (`canton-machala`, `canton-pinas`…), para que una ovitrampa instalada fuera de las zonas pequeñas tenga una. Si un punto cae en varias zonas, se elige la de menor área, así que las pequeñas siempre ganan.

**Limitación: no son límites oficiales.** Los polígonos salen de OpenStreetMap (© colaboradores de OpenStreetMap, [ODbL](https://www.openstreetmap.org/copyright)), los dibujan voluntarios y están simplificados, con hasta unos 23 m de diferencia respecto al original. Cerca de un borde, una ovitrampa puede quedar asignada al cantón vecino. Sirven para agrupar lecturas, no como referencia legal ni catastral. Procedencia y comprobaciones: [fase5/FUENTES.md](fase5/FUENTES.md#límites-cantonales-openstreetmap).

### Instalación de ovitrampas por QR

Supervisión imprime las etiquetas **antes** de saber dónde irá cada ovitrampa; la ubicación oficial es el GPS de quien la coloca.

| En pantalla | En la base | Cómo se llega |
|---|---|---|
| Sin instalar | `SIN_INSTALAR` | Al generar el lote. No se publica: inspection-service no la conoce. |
| Instalada | `ACTIVO` | Primer escaneo del técnico. |
| Fuera de servicio | `INACTIVO` | Supervisión. |
| Retirada | `RETIRADO` | Final; también para un QR perdido o nunca usado. |

«Reubicada» no es un estado sino un hecho del historial (`movimiento_objeto`): la trampa sigue instalada y las inspecciones anteriores conservan su ubicación.

| Ruta (tag-service) | Rol |
|---|---|
| `POST`, `GET /api/objetos/lotes`; `GET …/lotes/:id/qr.pdf`, `GET /api/objetos/:id/qr.pdf` | SUPERVISOR, ADMIN |
| `POST /api/objetos/:id/instalacion` | TECNICO |
| `POST /api/objetos/:id/reubicacion`, `GET /api/objetos/:id/movimientos` | SUPERVISOR, ADMIN |
| `GET /api/objetos/instalaciones` (quién instaló cada una, cuándo y dónde) | SUPERVISOR, ADMIN |

- El cuerpo lleva un UUID del teléfono (repetirlo no duplica), la firma de la etiqueta, el GPS con su precisión y la hora de captura. El usuario y el rol salen del token.
- Precisión máxima `INSTALACION_PRECISION_MAX_M` (15 m). La app recibe el valor en `POST /api/etiquetas/verificar` y lo guarda para trabajar sin señal; manda el servidor.
- Una trampa ya instalada nunca se pisa: otro envío responde 409. Con dos a la vez gana uno (`SELECT … FOR UPDATE`). `PATCH` ya no acepta `ubicacion` en ovitrampas.
- Instalar no crea una inspección: contaría como lectura de 0 huevos.
- `tag.registered` lleva `instalada_en`, que `trampas` guarda para contar «sin lectura» desde la instalación.

### Cómo se enlazan sin compartir base

- tag-service publica `tag.registered` (con `objeto_id`, `nombre`, `tipo` [`OVITRAMPA`, `PUNTO_CRITICO` o `VIVIENDA`], `estado`, el `zona_id` de la trampa y su ubicación) cuando crea o cambia una trampa. inspection-service lo consume y mantiene en MongoDB un **modelo de lectura** (colección `trampas`, que guarda `nombre`, `tipo`, `estado` y `zona_id`) con ubicación en formato GeoJSON, para consultar sin llamar a PostgreSQL; el `nombre` permite mostrar la ruta del día sin llamar a tag-service (los eventos anteriores a este campo se aceptan sin él, y un `PATCH` del objeto lo completa).
- La inspección guarda solo el `objeto_id` (UUID), la zona (tomada de la trampa) y el id del técnico, en un documento autosuficiente.
- epi-service no lee las inspecciones de otro servicio: escucha `inspection.created` (con `objeto_id`, `zona_id`, `tipo`, `huevos` y `timestamp`) y agrega sobre su propia colección `conteos_huevos`.
- tag-service publica `zona.updated` (con `zona_id`, `nombre`, `parroquia` y `geom` en GeoJSON) al crear o cambiar una zona; epi-service lo consume y mantiene su propia copia de lectura de `zonas`.
- `tag.registered` va en el stream `eventos:tags` y `zona.updated` en `eventos:zonas`. Un objeto no se borra: pasa a estado `RETIRADO`.
- **Única excepción, los datos de demostración** ([DATOS-DEMO.md](DATOS-DEMO.md)): llevan `lote` (campo opcional en los eventos anteriores) y se borran solo por él. El evento `demo.borrado` (`lote`) en `eventos:zonas` y `eventos:inspecciones` pide a epi y notification que quiten lo suyo.

### Dueño de cada colección

| Servicio | Colecciones de MongoDB |
|---|---|
| inspection-service | `inspecciones`, `trampas`, `parroquias`, `parroquias_urbanas`, `asignaciones`, `auditoria`, `reportes_ciudadanos`, `fs.files` / `fs.chunks`, `fotos_reportes.files` / `.chunks` |
| datos-service (base `vectortrack_datos`) | `casos_semanales`, `clima_semanal`, `enos_mensual`, `provincias`, `fuentes`, `ingestas` |
| epi-service | `conteos_huevos`, `zonas` (su copia de lectura) |
| ml-service | `predicciones`, `modelos`, `backtests` (base `vectortrack_ml`) |

Las series epidemiológicas y de clima son de datos-service: ml-service las lee **solo por su API** y se entera de los cambios por `datos.updated`. Las fuentes, licencias y límites están en [fase5/FUENTES.md](fase5/FUENTES.md). Solo se guardan agregados por provincia o cantón, ningún dato personal.

Aparte, inspection-service es dueño de la base `vectortrack_geolab` (`barrios`, `viviendas`, `ovitrampas`, `focos`, `intervenciones`): un laboratorio geográfico con datos **simulados** para las evidencias de índices y consultas 2dsphere. No alimenta la operación ni se comparte con otros servicios.

Dos términos parecidos que no son lo mismo: en las **alertas**, una ovitrampa *positiva* es una inspección con huevos; en el **mapa** del panel, una ovitrampa *con focos* es una ovitrampa de la geobase simulada con al menos un foco en el periodo filtrado. El mapa nunca las llama «positivas».

## 5. MongoDB a fondo

### Colecciones

| Colección | Tipo | Contenido y decisión de modelado |
|---|---|---|
| inspecciones | Normal | Un documento por visita. El formulario va **embebido** (se lee siempre junto) y el objeto se **referencia** por UUID. |
| trampas | Normal (lectura) | Copia de lectura en inspection-service, con `nombre`, `tipo`, `estado`, `zona_id` y GeoJSON para consultas geográficas. Se actualiza con `tag.registered`. `parroquia_id` y `urbana_id` se calculan aquí con `$geoIntersects`. |
| parroquias | Normal (2dsphere) | Las 64 parroquias oficiales de El Oro (CONALI), con su `MultiPolygon`, fuente y licencia. Se cargan al arrancar. Son las únicas que suman: cada ovitrampa cae en una. |
| parroquias_urbanas | Normal (2dsphere) | Opcional: subdivisión de la cabecera (Prefectura de El Oro, LOTAIP 2023), con referencia a su `parroquia_id`. Se quita con `PARROQUIAS_URBANAS=no`. |
| asignaciones | Normal | Un documento por técnico: `_id` es su número de usuario y `parroquias` una lista **embebida** de códigos, porque se lee y se cambia entera. También quién la cambió y cuándo. No limita lo que el técnico puede ver ni registrar: solo ordena lo que la app enseña primero. |
| zonas | Normal (lectura) | Copia de lectura en epi-service. Se actualiza con `zona.updated`. |
| conteos_huevos | Time-series | Un punto por inspección de ovitrampa: trampa y zona como metadatos; huevos, `inspeccion_id`, semana epidemiológica y `origen` (`SIMULADO` o `CAMPO`) como medidas. Sin técnico. No admite índice único ni se corrige: se conserva la primera lectura de cada inspección. |
| casos_semanales, clima_semanal | Normal, índice único compuesto | En datos-service. No son time-series porque la ingesta repite las mismas semanas y necesita upsert por (provincia, año, semana, fuente). |
| enos_mensual, fuentes, ingestas | Normal | Índice ONI de NOAA; licencia y cita de cada fuente; bitácora de cada ingesta con su checksum. |
| predicciones | Normal | Pronósticos por zona y horizonte, con la versión del modelo. |
| auditoria | Normal + TTL | Acciones relevantes; se borran solas a los 90 días. |
| fs.files / fs.chunks | GridFS | Fotos de inspección. |
| reportes_ciudadanos | Normal (2dsphere) | Avisos de criaderos hechos por ciudadanos: `tipo_criadero` (lista cerrada), punto **redondeado a ~100 m**, `usuario_id` sin nombre ni correo, `simulado: true` mientras haya datos de prueba. No son inspecciones y no entran en los indicadores. Quien reporta puede editarlo o anularlo mientras nadie lo atienda ni lo descarte; un anulado se conserva sin foto y no cuenta en ningún conteo. |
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
| 400 | Datos o fotos inválidos, o más de 4 fotos. Cada foto se comprueba por sus primeros bytes, que deben coincidir con el tipo declarado, y se guarda re-codificada a JPEG, sin EXIF (la validación usa el GPS del cuerpo, no el de la foto). |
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
db.trampas.createIndex({ parroquia_id: 1, urbana_id: 1 })             // filtro por parroquia
db.parroquias.createIndex({ geometria: "2dsphere" })                  // en qué parroquia cae un punto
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

// Actualizar sin reemplazar el documento: marcar el evento como publicado
// (servicios/ms3-inspecciones/src/eventos/publicador.ts)
db.inspecciones.updateOne({ _id: id }, { $set: { sincronizado: true } })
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

Redis guarda dos clases de cosas: **mensajería y contadores**, que solo existen allí, y **datos derivados** (caché, ranking, cobertura, ciudadanos únicos), que se pueden borrar y reconstruir desde MongoDB, la fuente de verdad. Esta sección describe lo que hay en el código.

### Claves

| Clave | Tipo | TTL | Quién escribe y para qué |
|---|---|---|---|
| `ranking:ipo:{semana}` | Sorted set | 90 días | epi-service: zonas por IPO. Miembro: id de zona; score: IPO (%). |
| `activas:{zona}` | Set | sin TTL | inspection-service: UUID de las ovitrampas `ACTIVO` de la zona. |
| `visitadas:{zona}:{semana}` | Set | 35 días | inspection-service: UUID de las ovitrampas inspeccionadas esa semana. |
| `activos:ciudadanos:{semana}` | HyperLogLog | 365 días | inspection-service: ciudadanos distintos que reportaron, como HMAC-SHA256 del `usuario_id`. |
| `activos:ciudadanos:union:{semana}` | HyperLogLog | 60 s | Destino temporal de `PFMERGE` para el total de 4 semanas. |
| `cache:indicadores:{zona}:{semana}` | String JSON | `EPI_CACHE_TTL_S` (300 s) | epi-service: indicadores del panel. Se borra al llegar un evento. |
| `cache:publico:mapa:{semana}` | String JSON | 10 minutos | inspection-service: niveles por cantón y parroquia de la portada sin sesión. `{semana}` es la última cerrada. |
| `cache:publico:contornos` | String JSON | 1 hora | inspection-service: límites de las 64 parroquias para dibujarlas. |
| `cache:publico:tendencia` | String JSON | 10 minutos | datos-service: casos semanales de El Oro. |
| `ratelimit:general:{ip}`, `ratelimit:login:{ip}`, `ratelimit:publico:{ip}` | Contador (Lua: `INCR` + `PEXPIRE`) | 1 minuto | api-gateway: límite de peticiones por IP. |
| `auth:corte:{usuarioId}` | String (ms desde 1970, Lua) | vida del token + 5 min (65 min) | auth-service: al desactivar a alguien o cambiarle el rol. api-gateway la lee en cada petición y responde 401 a los tokens emitidos hasta ese momento. |
| `auth:google:nonce:{nonce}` | String | 30 minutos, un solo uso | auth-service: valor que Google devuelve dentro del token, para que uno robado no se pueda reutilizar. No lleva ningún dato de la persona. |
| `auth:2fa:pendiente:{sha256}` | String JSON | 5 minutos, un solo uso | auth-service: ingreso a medias (contraseña o Google ya comprobados). La clave es la huella del ticket; el valor, el id, el paso que falta y, si toca, el `google_sub` por unir. |
| `auth:2fa:alta:{usuarioId}` | String (cifrado) | 10 minutos | auth-service: secreto TOTP sin confirmar. |
| `auth:2fa:fallos:{usuarioId}` | Contador (Lua) | 15 minutos | auth-service: intentos de código seguidos; desde el quinto se espera. |
| `auth:2fa:diario:{usuarioId}` | Contador (Lua) | 24 horas | auth-service: códigos errados del día; con 15, la cuenta espera 24 horas. |
| `reportes:u:{usuarioId}:{fecha}`, `reportes:ip:{ip}:{fecha}` | Contador (Lua) | hasta acabar el día | inspection-service: reportes ciudadanos del día (hora de Ecuador) por usuario (10) y por IP (30). Los dos se comprueban y consumen en un solo `EVAL`. |

`{semana}` es la semana epidemiológica (`AAAA-SS`: de domingo a sábado, hora de Ecuador; la semana 1 es la que contiene el 4 de enero). **No es la semana ISO.** La misma regla está en epi-service (`SemanaEpi`), inspection-service (`semana.ts`) y el panel (`core/semana.ts`). Dos cálculos usan otra semana: «Mis números» de la app (desde el lunes) y la alerta de zona reincidente de notification-service (`semanaIso`).

### Corte de sesiones

El JWT dura 60 minutos y cada servicio lo valida sin consultar nada. Para que desactivar a alguien o cambiarle el rol valga enseguida, auth-service anota `auth:corte:{usuarioId}` después de confirmar en PostgreSQL y el gateway compara esa hora con `emitido_ms` del token (con `iat` si el token es anterior a este dato).

- **Entrar justo después funciona, también en el mismo segundo.** Todo va en milisegundos. El login relee la fila con `FOR SHARE` y el cambio toma su hora con la fila bloqueada (`FOR UPDATE`): un token lleva el rol viejo y queda cortado, o el nuevo y vale.
- **Es 401 y no 403**, con `codigo: "CUENTA_CAMBIADA"`: con un 401 la app móvil pausa su cola; con un 403 la daría por rechazada.
- **Redis caído:** el gateway deja pasar y lo registra una vez. Si falla al anotar, el cambio se guarda igual y la respuesta lleva `sesion_cortada: false`; repetir la petición repite el corte.
- **Límites:** una conexión SSE ya abierta sigue hasta que se reconecta; los puertos directos 8081-8087 (solo en desarrollo) no pasan por el gateway.

### Verificación en dos pasos

Solo `SUPERVISOR` y `ADMIN`. TOTP (SHA-1, 6 dígitos, 30 s, se admite un intervalo antes o después), voluntaria salvo que `SEGUNDO_FACTOR_OBLIGATORIO` nombre el rol.

- **Todos los tokens salen de `EmisorTokens.emitir`**, así que ni la contraseña ni Google se saltan el segundo paso. `login` y `google` responden **409** (`SEGUNDO_FACTOR`, o `ALTA_SEGUNDO_FACTOR` si hay que activarlo) con un ticket que **no es un JWT**: no abre ninguna otra ruta. Es 409 para que las apps anteriores muestren el texto del servidor.
- **Un código no sirve dos veces:** se guarda el último intervalo aceptado y se avanza con un solo `UPDATE`.
- **Cinco intentos fallidos:** 15 minutos de espera (429 con `esperaSegundos`), también para códigos de recuperación, desactivar y regenerar.
- **Cuentas sin contraseña** (solo Google): activar, pedir códigos y desactivar se confirman con Google en su lugar. Quien tiene contraseña no puede usar Google para saltársela.
- **Tope de 15 errados en 24 horas:** la cuenta espera 24 horas. Acertar no lo reinicia y lo que no se llega a comprobar no cuenta; lo quitan el restablecimiento y el paso de las horas. Con la contraseña en mano quedan unas 45 probabilidades en un millón al día.
- **Guardado:** secreto de 160 bits con AES-256-GCM ligado al id del usuario; 10 códigos de recuperación de un solo uso como HMAC-SHA256. Las dos claves salen de `SEGUNDO_FACTOR_CLAVE`.
- **Restablecer** (otro ADMIN, nunca el propio) borra el segundo factor y corta las sesiones. Si no queda ningún ADMIN que pueda entrar: `scripts/restablecer-2fa`.
- **Sin Redis o sin la clave**, las cuentas con segundo factor no entran (503); las demás, como siempre.
- **Registro** en `segundo_factor_registro`: activar, desactivar, regenerar, restablecer, fallo, bloqueo y uso de un código de recuperación, con ids y hora; 90 días.

### Streams y Pub/Sub

| Stream | Evento | Publica | Consume (grupo) | Si falla 5 veces |
|---|---|---|---|---|
| `eventos:inspecciones` | `inspection.created` | inspection-service | `epi-service`, `notification-service` | `eventos:inspecciones:dlq:epi`, `eventos:inspecciones:dlq:notification` |
| `eventos:tags` | `tag.registered` | tag-service | `inspection-service` | `eventos:tags:dlq` |
| `eventos:zonas` | `zona.updated` | tag-service | `epi-service` | `eventos:zonas:dlq` |
| `eventos:datos` | `datos.updated` | datos-service | `ml-service` | sin cola de errores |
| `eventos:alertas` | `alert.raised` | notification-service | **nadie todavía** | — |
| `eventos:pronosticos` | `forecast.updated` | ml-service | **nadie todavía** | — |

El canal Pub/Sub `alertas` lleva cada alerta a notification-service, que la empuja al panel por **SSE** (no hay WebSocket).

Los streams se recortan con `MAXLEN ~10000` (las colas de errores, `~1000`) en los que publican tag, inspection y notification. Con consumer groups, lo que un consumidor no confirmó se vuelve a entregar cuando regresa (`XPENDING`, `XAUTOCLAIM`).

### Estructuras derivadas: reglas y reconstrucción

- **Primero MongoDB.** Se escribe en Redis después de guardar.
- **Nunca claves parciales.** Cada actualización escribe solo si la clave existe. Si no existe (borrada o vencida), se reconstruye entera desde MongoDB con `DEL` + carga + `EXPIRE` dentro de `MULTI`.
- **Repetir no duplica.** El ranking **recalcula** la zona y hace `ZADD` con el valor nuevo (nunca `ZINCRBY`); `SADD` y `PFADD` no cambian con un miembro repetido.
- **Sin lecturas no es 0 %.** Una zona sin ovitrampas leídas no entra en el ranking (`ZREM` si las pierde) y la API la devuelve aparte en `sin_lecturas`.
- **Redis caído:** la respuesta sale de MongoDB y lo indica con `calculado_con: "mongodb"`. Las inspecciones no esperan a Redis. Los reportes ciudadanos sí responden 503, porque el límite de uso por usuario e IP falla cerrado.

| Estructura | Se reconstruye desde | Solo | A mano (solo ADMIN) |
|---|---|---|---|
| Ranking | `conteos_huevos` (la misma agregación de los indicadores) | Al leer o actualizar si falta la clave | `POST /api/epi/ranking/reconstruir?semana=` |
| Cobertura | `trampas` e `inspecciones` | Al arrancar, al reconectar y si falta la clave | `POST /api/trampas/cobertura/reconstruir` |
| Ciudadanos únicos | `reportes_ciudadanos` (53 semanas) | Al arrancar, al reconectar y si falta la clave | `POST /api/inspecciones/participacion/reconstruir` |

Un HyperLogLog no permite quitar elementos: cuando un ciudadano borra o anula reportes, se reconstruyen las semanas afectadas (los anulados no entran). Su conteo es aproximado (error estándar de 0,81 %). La clave del HMAC va en `PARTICIPACION_HMAC_SECRET`; sin ella no se escribe el HyperLogLog y el número sale de MongoDB.

La cobertura de una semana pasada se compara con las ovitrampas activas **de hoy**: no se guarda el histórico de altas y bajas. El orden de escritura dentro de cada servicio supone **una sola instancia**.

### No implementado

| Idea anterior | Estado |
|---|---|
| Sesiones y tokens de refresco en Redis (`sesion:{userId}`) | No implementado (Fase 4c). auth-service solo usa Redis para el corte de sesiones, los `nonce` de Google y lo pasajero de la verificación en dos pasos. |
| Búsqueda geográfica con claves geo (`geo:trampas`) | No se usa: la resuelve MongoDB con índices `2dsphere`. |
| Bitmap de cumplimiento (`cumplimiento:{fecha}`) | No implementado. |
| Lista de ruta del técnico (`ruta:{tecnicoId}:{fecha}`) | No implementado: «Hoy» muestra todas las ovitrampas activas. |

### Privacidad: IP e id de usuario en el disco

Las claves `ratelimit:*:{ip}`, `reportes:ip:{ip}:{fecha}`, `reportes:u:{usuarioId}:{fecha}`, `auth:corte:{usuarioId}` y `auth:2fa:*` vencen en memoria, pero Redis persiste con AOF (`appendfsync everysec`) y RDB: la IP y el id de usuario **siguen en los archivos del disco después del TTL**, hasta que el AOF se reescribe y la instantánea se reemplaza. Propuesta, **sin implementar**: usar en la clave un HMAC de la IP (y del id) con una clave del servidor, rotada cada cierto tiempo. El límite funcionaría igual y el disco no tendría la IP. Las claves derivadas de esta sección no llevan IP ni id de usuario.

### Comandos de referencia

```redis
ZRANGE ranking:ipo:2026-50 0 -1 REV WITHSCORES
TTL ranking:ipo:2026-50
SCARD activas:z-demo
SDIFF activas:z-demo visitadas:z-demo:2026-50
PFCOUNT activos:ciudadanos:2026-50
XGROUP CREATE eventos:inspecciones epi-service 0 MKSTREAM
XPENDING eventos:inspecciones epi-service
```

Para buscar claves se usa `SCAN`, nunca `KEYS`. Guía de capturas: [evidencias/redis-estructuras.md](evidencias/redis-estructuras.md).

## 7. Cobertura NoSQL y evidencias

Cada característica se usa donde el dato lo pide, y cada una deja una evidencia para entregar en la materia.

| Característica | Dónde se usa | Evidencia |
|---|---|---|
| Modelado embebido vs referenciado | inspecciones | Diagrama de colecciones y justificación. |
| CRUD con operadores | Registrar inspecciones y copia de trampas | Consultas ejecutadas con resultados. |
| Índices simples, compuestos, parciales, TTL | inspecciones, auditoria | explain() antes y después. |
| Índice 2dsphere y consultas geográficas | Geocerca, trampas cercanas, parroquia de cada ovitrampa ([evidencia](evidencias/parroquias.md)) | Consulta con resultado y mapa. |
| Aggregation pipeline | Indicadores por zona, ranking | Pipeline comentado etapa por etapa. |
| Validación de esquema | inspecciones | Intento de inserción inválida rechazada. |
| Time-series | conteos_huevos | Consultas por rango de fechas. |
| GridFS y change streams | Fotos y publicación de eventos | Subida de foto y evento disparado. |
| Replica set | docker-compose de 3 nodos | Prueba de caída del primario. |
| Sorted set | Ranking de zonas por IPO | `ZRANGE ... REV WITHSCORES` y `TTL`. |
| Sets | Cobertura semanal de ovitrampas | `SCARD` y `SDIFF`. |
| HyperLogLog | Ciudadanos distintos que reportan | `PFCOUNT` y `MEMORY USAGE`. |
| Caché con TTL | Indicadores del panel | Tiempos con y sin caché. |
| Streams, consumer groups, Pub/Sub | Eventos y alertas | Mensaje enviado, confirmado y reprocesado. |
| Clave con TTL como marca de corte | Sesiones de usuarios desactivados o con otro rol | `GET`, `TTL` y el 401 del gateway. |
| Rate limiting con Lua atómico | Gateway y reportes ciudadanos | Resultados de cada comando. |
| Persistencia AOF y RDB | Contenedor Redis | Reinicio sin pérdida de datos. |

No implementado (ver sección 6): hash de sesiones, lista de ruta, claves geo y bitmap.

Medición recomendada: una tabla comparativa con tiempos de la misma consulta con y sin índice, con y sin caché, y tiempo de recuperación tras la caída del primario.

## 8. NFC, IA y aplicaciones

- **NFC:** etiqueta NTAG213/215 con NDEF (URL corta con UUID y firma HMAC), bloqueada en solo lectura. El backend valida firma, geocerca (GPS a unos 30 m) y marca de tiempo. El QR usa el mismo contenido y sirve de respaldo.
- **Plan de 5 etiquetas:** 2 ovitrampas, 1 punto crítico, 1 vivienda y 1 de pruebas (sin bloquear hasta el final).
- **IA:** pronóstico semanal por provincia, hasta 10 semanas desde el último dato confirmado ([criterio](../servicios/ms7-ml/FICHA_MODELO.md)) (Gradient Boosting o Random Forest con rezagos de casos, lluvia y temperatura) y detección de anomalías, entrenados con datos reales del MSP, OpenDengue e INAMHI/CHIRPS. Validación temporal y MAE/RMSE frente a una línea base. Los datos de inspección simulados se declaran como tales.
- **Móvil:** Ionic + Angular + Capacitor, con ruta del día, escaneo NFC/QR, formularios, fotos y modo offline.
- **Riesgo y roles:** el nivel por provincia sale de la tasa por 100 000 frenada por el canal endémico, y la tendencia va aparte ([FICHA_MODELO.md](../servicios/ms7-ml/FICHA_MODELO.md)). El gateway reserva `/api/datos` y `/api/ml` a SUPERVISOR y ADMIN; el ciudadano solo llega a `/api/datos/situacion/ciudadano`.
- **Web:** Angular + Leaflet, con mapa de trampas, curva epidémica con pronóstico, alertas y gestión de etiquetas. El mapa base es de Stadia Maps; condiciones, privacidad y lo que falta para publicar con dominio propio (fase 6) están en [MAPA.md](MAPA.md).

### App de campo

1. Login contra auth-service; solo entran `TECNICO`, `SUPERVISOR` y `ADMIN`.
2. Instalar (técnico) y reubicar (supervisión, con conexión) al escanear una ovitrampa; la instalación pasa por la misma cola que las inspecciones.
3. Ruta del día: trampas activas por zona (`GET /api/trampas`), guardadas en el teléfono para trabajar sin señal. El técnico ve primero las de sus parroquias (`GET /api/asignaciones/mias`); el teléfono baja todas, así que «Ver todas» y los QR de otra zona funcionan también sin señal.
4. Lectura de la etiqueta detrás de la interfaz `CanalLectura`: QR (cámara o URL pegada) y NFC (preparado, sin conectar); como último recurso, `MANUAL` desde la ruta.
5. Formulario (`CON_AGUA` o `SECA`, huevos, observaciones), hasta 4 fotos y GPS; el formulario a medias se guarda solo como borrador. Al confirmar el envío, la inspección pasa por una cola en IndexedDB con su UUID.
6. Se envía al confirmar, al volver la red o a mano (solo a mano con «Envío automático» apagado). Un rechazo (400, 403, 409, 413 o 422) queda en «Enviar» con su motivo y se puede corregir; los errores de red y 5xx se reintentan con espera creciente.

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
