# AEDEX: informe de la capa de datos

Materia: Bases de datos no estructuradas. AEDEX, «Vigilancia del dengue en El Oro».

Las decisiones de diseño están en [ARQUITECTURA.md](ARQUITECTURA.md). Este informe describe lo que hace el código.

> **Sobre las capturas:** están en `docs/evidencias/bd/`, una carpeta **no versionada** en git. En un clon nuevo los enlaces a imágenes aparecen rotos; hay que copiar la carpeta aparte.

> **Sobre los datos:** los conteos de huevos y las inspecciones de las capturas son **datos de demostración** (lote `datos-demo`, origen `SIMULADO`). Los casos de dengue son **reales** (OpenDengue y MSP). Detalle en la sección 6.

## 1. Arquitectura de datos

Cada servicio es dueño de sus datos: ninguno lee la base de otro, solo usa su API o sus eventos.

| Motor y base | Dueño | Qué guarda | Por qué ese motor |
|---|---|---|---|
| PostgreSQL `auth_db` | auth-service | Usuarios y roles | Datos relacionales, pocos y estables, con restricciones (`UNIQUE`, `CHECK`). |
| PostgreSQL + PostGIS `tag_db` | tag-service | Zonas, objetos de campo y etiquetas | Integridad referencial (zona 1-N objeto 1-N etiqueta) y geometrías validadas. |
| MongoDB `inspection_db` | inspection-service | `inspecciones`, `trampas` (copia de lectura), `reportes_ciudadanos` (con su subdocumento `revision`), `asignaciones` (parroquias de cada técnico, en una lista embebida), `auditoria`, fotos en GridFS | Documentos autosuficientes (formulario y revisión embebidos), índices 2dsphere, GridFS y change streams. |
| MongoDB `notification_db` | notification-service | `alertas`, `positivas` | Índices únicos parciales para no duplicar alertas y TTL para la ventana móvil. |
| MongoDB `vectortrack_datos` | datos-service | `casos_semanales`, `clima_semanal`, `enos_mensual`, `provincias`, `fuentes`, `ingestas` | Varias fuentes con esquema propio, upsert por clave natural y agregaciones. |
| MongoDB `vectortrack_epi` | epi-service | `conteos_huevos` (time-series), `zonas` (copia de lectura) | Series de tiempo y aggregation pipelines. |
| MongoDB `vectortrack_ml` | ml-service | `modelos`, `predicciones`, `backtests` | Resultados de entrenamiento como documentos versionados. |
| MongoDB `vectortrack_geolab` | inspection-service | `barrios`, `viviendas`, `ovitrampas`, `focos` (**simulados**) | Laboratorio de consultas 2dsphere; no alimenta la operación. |
| Redis | varios | Eventos, ranking, cobertura, conteo de ciudadanos, caché y límites | Estructuras en memoria con TTL, operaciones atómicas y mensajería. |

**Fuente de verdad.** MongoDB es la fuente de verdad de los datos operativos y analíticos; los maestros (usuarios, zonas, objetos, etiquetas) viven en PostgreSQL. El ranking, la cobertura, el conteo de ciudadanos y la caché de Redis son **derivados y reconstruibles** desde MongoDB. Los streams y los contadores de límite existen solo en Redis, y por eso Redis persiste en disco.

MongoDB corre como replica set de 3 nodos (`rs0`), requisito de los change streams. Sharding y transacciones no están implementados.

![Árbol de bases en Compass](evidencias/bd/mongo_arbol_bases.png)

*Las seis bases de MongoDB en Compass, con las colecciones de `vectortrack_datos` desplegadas.*

## 2. Redis

Los comandos siguientes son los que emite el código, escritos en sintaxis `redis-cli`; `<...>` marca un parámetro. `{semana}` es la semana epidemiológica `AAAA-SS` (domingo a sábado, hora de Ecuador).

Para buscar claves el código usa siempre `SCAN` (por ejemplo `SCAN <cursor> MATCH ranking:ipo:* COUNT 200`), **nunca `KEYS`**, que bloquea el servidor.

| Clave | Tipo | TTL |
|---|---|---|
| `ranking:ipo:{semana}` | Sorted set | 90 días |
| `activas:{zona}` | Set | sin TTL |
| `visitadas:{zona}:{semana}` | Set | 35 días |
| `activos:ciudadanos:{semana}` | HyperLogLog | 365 días |
| `eventos:*` | Stream | sin TTL |
| `cache:indicadores:{zona}:{semana}` | String (JSON) | 300 s (`EPI_CACHE_TTL_S`) |
| `cache:publico:mapa:{semana}`, `cache:publico:tendencia` | String (JSON) | 600 s |
| `cache:publico:contornos` | String (JSON) | 3600 s |
| `ratelimit:{general,login,publico}:{ip}` | Contador | 1 minuto |
| `reportes:u:{usuario}:{fecha}`, `reportes:ip:{ip}:{fecha}` | Contador | 2 días |

### 2.1 Ranking de zonas por IPO (sorted set)

Origen: `servicios/ms5-epi/.../ranking/RankingService.java`. Miembro: id de zona. Puntaje: índice de positividad de ovitrampas (%).

Actualizar una zona, con un script Lua que solo toca una clave existente (así no queda un ranking a medias):

```lua
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
if ARGV[2] == '' then redis.call('ZREM', KEYS[1], ARGV[1])
else redis.call('ZADD', KEYS[1], ARGV[2], ARGV[1]) end
return 1
```

Reconstruir la clave entera desde MongoDB y leerla:

```redis
MULTI
DEL ranking:ipo:<semana>
ZADD ranking:ipo:<semana> <ipo> <zona>
EXPIRE ranking:ipo:<semana> 7776000
EXEC
ZREVRANGE ranking:ipo:<semana> 0 -1 WITHSCORES
```

El puntaje se recalcula y se reemplaza (`ZADD`, nunca `ZINCRBY`): reentregar un evento no suma dos veces. Si Redis no responde, el ranking se calcula desde MongoDB.

![Sorted set del ranking](evidencias/bd/redis_ranking_ipo.png)

*`ranking:ipo:2026-51` en Redis Insight: 15 zonas con su IPO como puntaje y TTL activo.*

### 2.2 Cobertura semanal (sets)

Origen: `servicios/ms3-inspecciones/src/derivado.ts` y `trampas/cobertura.service.ts`. `activas:{zona}` tiene las ovitrampas en estado `ACTIVO`; `visitadas:{zona}:{semana}`, las inspeccionadas esa semana.

```redis
EXISTS activas:<zona>
SCARD activas:<zona>
SDIFF activas:<zona> visitadas:<zona>:<semana>
SREM activas:<zona> <objeto_id>
```

`SDIFF` devuelve las ovitrampas pendientes. Para añadir un miembro se usa un Lua que no crea claves parciales:

```lua
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
redis.call(ARGV[1], KEYS[1], ARGV[2])   -- SADD o PFADD
return 1
```

Si la clave falta, se rehace entera desde MongoDB dentro de una transacción:

```redis
MULTI
DEL visitadas:<zona>:<semana>
SADD visitadas:<zona>:<semana> <objeto_id> ...
EXPIRE visitadas:<zona>:<semana> 3024000
EXEC
```

`activas:{zona}` se carga igual, sin `EXPIRE`.

![Set de ovitrampas activas](evidencias/bd/redis_set_activas.png)

*`activas:sim-machala-centro`: 6 UUID de ovitrampas, sin límite de TTL.*

![Set de ovitrampas visitadas](evidencias/bd/redis_set_visitadas.png)

*`visitadas:sim-machala-centro:2026-51`: 4 visitadas en la semana (con las 6 activas, quedan 2 pendientes).*

### 2.3 Ciudadanos distintos (HyperLogLog)

Origen: `servicios/ms3-inspecciones/src/participacion/participacion.service.ts`. Antes de `PFADD`, el id de usuario pasa por **HMAC-SHA256** con una clave del servidor, así que en Redis no queda ningún identificador. Sin `PARTICIPACION_HMAC_SECRET` no se usa Redis y se cuenta en MongoDB.

```redis
PFADD activos:ciudadanos:<semana> <hmac_del_usuario>
EXPIRE activos:ciudadanos:<semana> 31536000
PFCOUNT activos:ciudadanos:<semana>
```

El total de las últimas 4 semanas une cuatro HyperLogLog en una clave temporal:

```redis
MULTI
DEL activos:ciudadanos:union:<semana>
PFMERGE activos:ciudadanos:union:<semana> activos:ciudadanos:<s0> activos:ciudadanos:<s1> activos:ciudadanos:<s2> activos:ciudadanos:<s3>
EXPIRE activos:ciudadanos:union:<semana> 60
PFCOUNT activos:ciudadanos:union:<semana>
EXEC
```

El conteo es aproximado (error estándar de 0,81 %) y usa muy poca memoria. Un HyperLogLog no permite quitar elementos: si se borra un reporte, se reconstruye la semana.

![HyperLogLog de ciudadanos](evidencias/bd/redis_hll_activos.png)

*`activos:ciudadanos:2026-51`: Redis lo muestra como `STRING` con cabecera `HYLL`, sin identificadores legibles.*

### 2.4 Eventos: streams y consumer groups

| Stream | Evento | Publica | Grupo consumidor | Cola de errores (5.ª entrega) |
|---|---|---|---|---|
| `eventos:inspecciones` | `inspection.created` | inspection-service | `epi-service`, `notification-service` | `eventos:inspecciones:dlq:epi`, `eventos:inspecciones:dlq:notification` |
| `eventos:tags` | `tag.registered` | tag-service | `inspection-service` | `eventos:tags:dlq` |
| `eventos:zonas` | `zona.updated` | tag-service | `epi-service` | `eventos:zonas:dlq` |
| `eventos:datos` | `datos.updated` | datos-service | `ml-service` | sin cola de errores |
| `eventos:alertas` | `alert.raised` | notification-service | ninguno todavía | — |
| `eventos:pronosticos` | `forecast.updated` | ml-service | ninguno todavía | — |

Publicar (`ms3-inspecciones/src/eventos/publicador.ts`):

```redis
XADD eventos:inspecciones MAXLEN ~ 10000 * evento inspection.created inspeccion_id <uuid> objeto_id <uuid> zona_id <zona> tipo <tipo> huevos <n> timestamp <iso>
```

Los datos de demostración añaden el campo `lote`.

Consumir (`ms4-notificaciones/src/alertas/consumidor.ts`; `inspection-service` hace lo mismo sobre `eventos:tags`):

```redis
XGROUP CREATE eventos:inspecciones notification-service 0 MKSTREAM
XREADGROUP GROUP notification-service <consumidor> COUNT 10 BLOCK <ms> STREAMS eventos:inspecciones >
XACK eventos:inspecciones notification-service <id>
XAUTOCLAIM eventos:inspecciones notification-service <consumidor> <ms_inactivo> 0-0 COUNT 10
XPENDING eventos:inspecciones notification-service <id> <id> 1
XADD eventos:inspecciones:dlq:notification MAXLEN ~ 1000 * id_original <id> error <motivo> ...
```

`epi-service` (`ms5-epi/.../eventos/Consumidor.java`) usa el grupo `epi-service` con `XREADGROUP`, y reclama los pendientes con `XPENDING` + `XCLAIM`.

El `XACK` se envía **después** de aplicar el evento. La entrega es al menos una vez, así que los consumidores deduplican (por ejemplo, por `inspeccion_id`). Las alertas en vivo usan además Pub/Sub: `PUBLISH alertas <json>` y `SUBSCRIBE alertas`, que notification-service empuja al panel por SSE.

![Stream de inspecciones](evidencias/bd/redis_stream_inspecciones.png)

*`eventos:inspecciones`: 3915 entradas `inspection.created`, junto a los otros cinco streams.*

![Consumer groups](evidencias/bd/redis_consumer_groups.png)

*Grupos `epi-service` y `notification-service`, cada uno con 0 pendientes.*

### 2.5 Límites de peticiones (Lua atómico)

Gateway (`ms0-gateway/src/limite.ts`), sobre `ratelimit:{nombre}:{ip}`:

```lua
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {n, redis.call('PTTL', KEYS[1])}
```

Reportes ciudadanos (`ms3-inspecciones/src/reportes/limite.ts`): comprueba los cupos por usuario y por IP y solo si caben ambos los consume, en un solo `EVAL`.

```lua
for i = 1, 2 do
  if tonumber(redis.call('GET', KEYS[i]) or '0') >= tonumber(ARGV[i]) then return i end
end
for i = 1, 2 do
  if redis.call('INCR', KEYS[i]) == 1 then redis.call('EXPIRE', KEYS[i], ARGV[3]) end
end
return 0
```

Si Redis cae, el gateway deja pasar (fail-open) y los reportes ciudadanos responden 503 (fail-closed).

### 2.6 Caché de indicadores

Origen: `ms5-epi/.../indicadores/CacheIndicadores.java`.

```redis
MGET cache:indicadores:<zona>:<semana> ...
SET cache:indicadores:<zona>:<semana> <json> EX 300
DEL cache:indicadores:<zona>:<semana>
SCAN <cursor> MATCH cache:indicadores:<zona>:* COUNT 500
```

La entrada se borra al llegar un evento. Si Redis falla, se responde desde MongoDB.

**Caché de la portada pública** (`ms3-inspecciones/src/publico/cache.ts` y `ms6-datos/internal/api/publico.go`). Son tres cadenas JSON que cualquiera puede pedir sin sesión, así que la caché evita que las visitas repitan la consulta:

```redis
GET cache:publico:mapa:<última semana cerrada>
SET cache:publico:mapa:<última semana cerrada> <json> EX 600
GET cache:publico:contornos          # EX 3600
GET cache:publico:tendencia          # EX 600
```

Aquí basta con el vencimiento, sin borrado por evento: los datos son de semanas ya cerradas. Si Redis falla o el valor está dañado, se responde desde MongoDB.

### 2.7 Persistencia

`docker-compose.yml` arranca Redis con AOF (`--appendonly yes --appendfsync everysec`) y RDB (`--save 60 1`), protegido con contraseña tomada de `.env`.

## 3. MongoDB

### 3.1 Colecciones, validación e índices

`inspection-service` crea cada colección con `$jsonSchema` y `validationAction: 'error'` (`ms3-inspecciones/src/mongo/esquema.ts`):

```javascript
// inspection_db
db.trampas.createIndex({ ubicacion: '2dsphere' })
db.trampas.createIndex({ parroquia_id: 1, urbana_id: 1 })
db.parroquias.createIndex({ geometria: '2dsphere' })
db.parroquias_urbanas.createIndex({ geometria: '2dsphere' })
db.parroquias_urbanas.createIndex({ parroquia_id: 1 })
db.inspecciones.createIndex({ gps: '2dsphere' })
db.inspecciones.createIndex({ objeto_id: 1, timestamp: -1 })
db.inspecciones.createIndex({ tecnico_id: 1, timestamp: -1 })
db.inspecciones.createIndex({ zona_id: 1, timestamp: -1 })
db.inspecciones.createIndex({ timestamp: -1 }, { partialFilterExpression: { sincronizado: false } })
db.reportes_ciudadanos.createIndex({ ubicacion: '2dsphere' })
db.reportes_ciudadanos.createIndex({ usuario_id: 1, creado_en: -1 })
db.reportes_ciudadanos.createIndex({ creado_en: 1, usuario_id: 1 })
db.reportes_ciudadanos.createIndex({ 'revision.estado': 1, creado_en: -1 })   // bandeja de revisión (3.4)
db.auditoria.createIndex({ creado_en: 1 }, { expireAfterSeconds: 7776000 })   // TTL 90 días
```

```javascript
// vectortrack_geolab (ms3-inspecciones/src/geolab/esquema.ts), datos simulados
db.barrios.createIndex({ geometria: '2dsphere' })
db.viviendas.createIndex({ ubicacion: '2dsphere' })
db.viviendas.createIndex({ barrio_id: 1 })
db.ovitrampas.createIndex({ ubicacion: '2dsphere' })
db.focos.createIndex({ ubicacion: '2dsphere' })
db.focos.createIndex({ barrio_id: 1 })
db.intervenciones.createIndex({ fecha: -1 })
db.intervenciones.createIndex({ barrio_id: 1, fecha: -1 })

// notification_db (ms4-notificaciones/src/mongo.ts)
// alertas: únicos parciales { inspeccion_id, regla } y { zona_id, semana, regla };
//          además { creada_en: -1, _id: -1 } y { zona_id: 1, creada_en: -1 }
db.positivas.createIndex({ zona_id: 1, ocurrida_en: 1 })
db.positivas.createIndex({ ocurrida_en: 1 }, { expireAfterSeconds: 2592000 })  // TTL 30 días

// vectortrack_ml (ms7-ml/app/almacen.py)
db.predicciones.createIndex({ version: 1, provincia: 1 }, { unique: true })
db.modelos.createIndex({ creado: -1 })
```

En `vectortrack_datos` (`ms6-datos/internal/almacen/almacen.go`) hay validadores e índices únicos compuestos: `casos_semanales` por `{nivel, provincia, canton, anio, semana, fuente}`, `clima_semanal` por `{provincia, anio, semana, fuente}` y `enos_mensual` por `{anio, mes, fuente}`. La ingesta hace upsert por esa clave (`updateOne` con `upsert` en `bulkWrite`), así que repetirla no duplica.

Consultas geográficas usadas (`ms3-inspecciones`): `$near` con `$maxDistance` para trampas cercanas, `$geoNear` para calcular la distancia de la geocerca y `$geoIntersects` para validar los barrios simulados.

**Parroquias.** `parroquias` guarda los 64 límites oficiales de El Oro como `MultiPolygon`. Son datos propios de una base documental: cada documento lleva su geometría completa, y el índice `2dsphere` responde en qué polígono cae un punto.

| Pregunta | Operador | Plan | Devueltos | Claves | Documentos |
|---|---|---|---|---|---|
| ¿En qué parroquia está esta ovitrampa? | `$geoIntersects` | `FETCH > IXSCAN(geometria_2dsphere)` | 1 | 9 | 1 |
| La misma, sin índice | `$geoIntersects` | `COLLSCAN` | 1 | 0 | 64 |
| Ovitrampas dentro de Machala (cabecera) | `$geoWithin` | `FETCH > IXSCAN(ubicacion_2dsphere)` | 47 | 51 | 47 |
| Reportes ciudadanos dentro de Machala | `$geoWithin` | `FETCH > IXSCAN(ubicacion_2dsphere)` | 36 | 41 | 37 |

El resultado de la primera consulta se guarda en `trampas.parroquia_id`, y así los filtros diarios usan un índice compuesto normal. Consultas y resultado: [evidencias/parroquias.md](evidencias/parroquias.md).

Las fotos van en **GridFS** (buckets `fs` y `fotos_reportes`). El evento de inspección se publica con un **change stream** (`watch([{ $match: { operationType: 'insert' } }])`); un barrido sobre `sincronizado: false` recoge lo que quedó pendiente.

![Colecciones de datos](evidencias/bd/mongo_datos_colecciones.png)

*`vectortrack_datos`: tamaño, documentos e índices de sus seis colecciones.*

![Documentos de casos semanales](evidencias/bd/mongo_casos_semanales_docs.png)

*`casos_semanales`: documentos reales de OpenDengue con fuente, semana y la ingesta que los trajo.*

### 3.2 Colección time-series `conteos_huevos`

Origen: `ms5-epi/.../indicadores/Conteos.java`. Equivale a:

```javascript
db.createCollection('conteos_huevos', {
  timeseries: { timeField: 'timestamp', metaField: 'meta', granularity: 'hours' }
})
db.conteos_huevos.createIndex({ 'meta.zona_id': 1, timestamp: 1 }, { name: 'zona_fecha' })
db.conteos_huevos.createIndex({ inspeccion_id: 1 }, { name: 'inspeccion' })
```

Cada punto lleva `meta: { zona_id, objeto_id }`, `inspeccion_id`, `huevos`, `semana` y `origen` (y `lote` en la demostración), sin datos del técnico. Una time-series no admite índice único, así que antes de insertar se busca el `inspeccion_id`.

![Time-series en epi](evidencias/bd/mongo_epi_timeseries.png)

*`vectortrack_epi`: `conteos_huevos` marcada como TIMESERIES (3 índices) y la copia de `zonas`.*

![Documentos de conteos](evidencias/bd/mongo_conteos_huevos_docs.png)

*Puntos de `conteos_huevos`, todos con `origen: "SIMULADO"` y `lote: "datos-demo"`.*

### 3.3 Aggregation pipelines

**Indicadores por zona y semana** (epi-service, `Conteos.pipeline`). Primero agrupa por ovitrampa, para que dos visitas no cuenten dos ovitrampas:

```javascript
db.conteos_huevos.aggregate([
  { $match: { 'meta.zona_id': { $in: zonaIds }, timestamp: { $gte: desde, $lt: hasta } } },
  { $group: { _id: { zona: '$meta.zona_id', semana: '$semana', objeto: '$meta.objeto_id' },
              huevos: { $sum: '$huevos' },
              origenes: { $addToSet: '$origen' } } },
  { $group: { _id: { zona: '$_id.zona', semana: '$_id.semana' },
              leidas: { $sum: 1 },
              positivas: { $sum: { $cond: [{ $gt: ['$huevos', 0] }, 1, 0] } },
              huevos: { $sum: '$huevos' },
              origenes: { $push: '$origenes' } } },
  { $lookup: { from: 'zonas', localField: '_id.zona', foreignField: '_id', as: 'zona' } }
], { hint: 'zona_fecha' })
```

El `hint` fija el índice por zona: con pocos datos MongoDB prefiere recorrer los buckets por fecha, cuyo coste crece con el número de zonas.

**Tasa de dengue por provincia** (datos-service, `PipelineRanking`), sobre casos reales:

```javascript
db.casos_semanales.aggregate([
  { $match: { nivel: <nivel_provincia>, canton: '', estado: <estado_ok>, orden: { $in: semanas } } },
  { $sort: { prioridad: -1 } },
  { $group: { _id: { p: '$provincia', o: '$orden' }, casos: { $first: '$casos' } } },
  { $group: { _id: '$_id.p', casos: { $sum: '$casos' }, semanas: { $sum: 1 } } },
  { $lookup: { from: 'provincias', localField: '_id', foreignField: '_id', as: 'p' } },
  { $unwind: '$p' },
  { $project: { casos: 1, semanas: 1, nombre: '$p.nombre', poblacion: '$p.poblacion',
                tasa: { $round: [{ $divide: [{ $multiply: ['$casos', 100000] }, '$p.poblacion'] }, 2] } } },
  { $sort: { tasa: -1, _id: 1 } }
])
```

Si dos fuentes cubren la misma semana, `$sort` + `$first` deja la de mayor prioridad.

**Mapa público por cantón y parroquia** (inspection-service, `ParroquiasService.resumen`, que también usa el panel). El `$lookup` lleva su propio pipeline y une por el índice `{objeto_id, timestamp}` de `inspecciones`:

```javascript
db.trampas.aggregate([
  { $match: { tipo: 'OVITRAMPA' } },
  { $lookup: { from: 'inspecciones', localField: '_id', foreignField: 'objeto_id', as: 'lecturas',
      pipeline: [ { $match: { timestamp: { $gte: desde, $lt: hasta } } },
                  { $group: { _id: null, n: { $sum: 1 }, huevos: { $sum: '$formulario.huevos' } } } ] } },
  { $set: { lecturas: { $first: '$lecturas' }, activa: { $eq: ['$estado', 'ACTIVO'] } } },
  { $group: { _id: { p: '$parroquia_id', u: '$urbana_id' },
      leidas: { $sum: { $cond: [{ $and: ['$activa', { $gt: ['$lecturas.n', 0] }] }, 1, 0] } },
      positivas: { $sum: { $cond: [{ $and: ['$activa', { $gt: ['$lecturas.huevos', 0] }] }, 1, 0] } } } }
])
```

(El código suma además `ovitrampas`, `inspecciones` y `huevos`, que la vista pública descarta.) Antes de responder, `publico/niveles.ts` cambia las cifras por un nivel (ninguna, hasta 1 de cada 4, hasta la mitad, más de la mitad) y **oculta las parroquias con menos de 5 ovitrampas leídas**, que quedan igual que las que no tienen datos. Es supresión de celdas pequeñas: un conteo de 1 o 2 podría señalar una casa. El cantón suma todas sus parroquias.

Las otras dos consultas públicas son `find`: `parroquias` con proyección (`nombre`, `canton`, `geometria_mapa`) y `casos_semanales` por `{nivel, provincia, canton, orden}`. Esta usa el prefijo `{nivel, provincia, canton}` del índice único; `orden` se filtra después (453 documentos leídos para devolver 52 el 25/12/2026).

**Pipeline de demostración en Compass** (no forma parte del código), sobre `vectortrack_epi.conteos_huevos`:

```javascript
[
  { $group: {
      _id: { zona: "$meta.zona_id", semana: "$semana" },
      inspecciones: { $sum: 1 },
      positivas: { $sum: { $cond: [ { $gt: ["$huevos", 0] }, 1, 0 ] } },
      huevos: { $sum: "$huevos" }
  } },
  { $addFields: {
      ipo: { $round: [ { $multiply: [ { $divide: ["$positivas", "$inspecciones"] }, 100 ] }, 2 ] }
  } },
  { $sort: { "_id.semana": -1, ipo: -1 } }
]
```

Este cuenta **inspecciones**, no ovitrampas distintas como el de epi-service. Si una ovitrampa se visita dos veces en la semana, su `ipo` puede diferir del que muestran el panel y el ranking.

![Pipeline de IPO en Compass](evidencias/bd/mongo_pipeline_ipo.png)

*El pipeline de demostración y su vista previa: IPO por zona y semana.*

### 3.4 Revisión de reportes ciudadanos

Supervisión y administración revisan los reportes de criaderos que envía la ciudadanía. Todo vive en la misma colección `reportes_ciudadanos`, con cuatro campos **opcionales** (`ms3 …/dominio.ts`, `…/mongo/esquema.ts`):

| Campo | Tipo | Para qué |
|---|---|---|
| `revision` | subdocumento | Estado de la revisión y su historial. **Ausente hasta la primera revisión**: un reporte sin `revision` cuenta como `RECIBIDO`, así que los 98 documentos anteriores siguen siendo válidos sin migrarlos. |
| `canton` | `enum` de los 14 cantones de El Oro | Lo elige la persona en una lista, sin GPS. Alimenta los filtros y el resumen por cantón. |
| `publicar_foto` | `bool` | «No publicar mi foto» (`false`). La foto la ve siempre el equipo de revisión; el campo solo frena cualquier uso público futuro. |
| `ubicacion_aproximada` | `bool` | `true` cuando la ubicación no vino del GPS (última conocida o centro del cantón). **Ausente = false**: solo se escribe cuando es `true`, así que los reportes anteriores y las versiones viejas de la app no cambian. Lo ven SUPERVISOR y ADMIN en `GET /api/inspecciones/revision` (bandeja y detalle) y la persona en `reportes/mios`. El `PUT` también lo acepta: un `PUT` sin el campo, o con `false`, lo quita (`$unset`), p. ej. al corregir con GPS. |

```javascript
// reportes_ciudadanos.revision (todos los campos del subdocumento, salvo motivo, son obligatorios; no admite otros)
{
  estado: 'RECIBIDO' | 'EN_REVISION' | 'ATENDIDO' | 'DESCARTADO' | 'POR_CORREGIR' | 'ANULADO',
  motivo: '…',                    // solo de la lista de abajo; no hay texto libre
  revisor_id: '42',               // quien revisó; null si la persona corrigió o anuló su propio reporte
  actualizado_en: ISODate('…'),
  historial: [ { estado, motivo?, revisor_id, en }, … ]   // maxItems: 20 en el validador; $slice: -20 al escribir
}
```

**Estados y transiciones.** `ATENDIDO`, `DESCARTADO` y `ANULADO` son finales. `ANULADO` solo lo pone quien envió el reporte.

| Desde | Puede pasar a |
|---|---|
| `RECIBIDO` | `EN_REVISION`, `ATENDIDO`, `DESCARTADO`, `POR_CORREGIR` |
| `EN_REVISION` | `RECIBIDO`, `ATENDIDO`, `DESCARTADO`, `POR_CORREGIR` |
| `POR_CORREGIR` | `ATENDIDO`, `DESCARTADO`; la persona lo corrige con `PUT` y vuelve a `RECIBIDO` |
| `ATENDIDO`, `DESCARTADO`, `ANULADO` | ninguno |
| `RECIBIDO`, `EN_REVISION`, `POR_CORREGIR` | además, `ANULADO`, solo por quien lo envió (`POST /api/inspecciones/reportes/:id/anular`) |

**Motivos** (lista cerrada, para que no se cuele un dato personal): `POR_CORREGIR` lleva `TIPO_NO_COINCIDE` o `UBICACION_DUDOSA`; `DESCARTADO`, `FOTO_NO_CLARA`, `NO_ES_CRIADERO`, `DUPLICADO` o `FUERA_DE_EL_ORO`; `ATENDIDO`, `VISITADO` o `RESUELTO_POR_EL_HOGAR`. `RECIBIDO` y `EN_REVISION` no llevan motivo. El servicio rechaza (400) un motivo que no sea de ese estado.

**Rutas.** Pasan por el gateway con el prefijo propio `/api/inspecciones/revision`, solo SUPERVISOR y ADMIN. Se usó otro prefijo en vez de ampliar los roles de `/api/inspecciones/reportes`, que sigue siendo solo de CIUDADANO. Ninguna respuesta incluye quién reportó.

| Verbo | Endpoint | Operación en MongoDB |
|---|---|---|
| GET | `/api/inspecciones/revision` | `find` con filtros `estado`, `canton` y `tipo`, `sort` por `creado_en` descendente y cursor `antes` (páginas de hasta 100) |
| GET | `/api/inspecciones/revision/resumen` | un `aggregate` con `$facet`: conteos por estado, tipo y cantón, últimos 7 y 14 días, y sin revisar hace más de 48 h |
| GET | `/api/inspecciones/revision/:id/foto` | descarga de GridFS (`fotos_reportes`) y **registro en `auditoria`** |
| PATCH | `/api/inspecciones/revision/:id` | `findOneAndUpdate` con `$set`, `$push` con `$slice` y **registro en `auditoria`** |

```js
// Cambio de estado: solo se aplica si el reporte sigue en el estado que quien revisa estaba viendo
db.reportes_ciudadanos.findOneAndUpdate(
  { _id: id, 'revision.estado': estadoEsperado },        // RECIBIDO también acepta documentos sin revision
  { $set: { 'revision.estado': nuevo, 'revision.revisor_id': revisorId, 'revision.actualizado_en': ahora },
    $push: { 'revision.historial': { $each: [ { estado: nuevo, motivo, revisor_id: revisorId, en: ahora } ], $slice: -20 } } },
  { returnDocument: 'after' }
)
```

- **Concurrencia:** el cuerpo del `PATCH` lleva `estado_esperado`. Si otra persona ya cambió el reporte, el filtro no encuentra nada y la respuesta es **409** con el `estado_actual`; no se pisa nada. Una transición no permitida también responde 409.
- **El `PUT` de la ciudadanía** (sección 7.7) ahora responde **409** si el reporte ya está `ATENDIDO` o `DESCARTADO`. Si estaba `POR_CORREGIR`, lo devuelve a `RECIBIDO` y anota el cambio en el historial con `revisor_id: null`. Por eso «foto no clara» descarta en vez de pedir corrección: el `PUT` no cambia la foto.
- **Auditoría de fotos y cambios:** no hay una colección nueva; se usa `auditoria`, con su TTL de 90 días. Ver una foto escribe `{ accion: 'reporte.foto_vista', usuario_id, detalle: { reporte_id } }` y cada cambio de estado, `{ accion: 'reporte.revisado', usuario_id, detalle: { reporte_id, de, a, motivo? } }`. El registro no guarda al autor del reporte, y un fallo al auditar se anota en el log sin tumbar la operación. Su validador no cambió (`creado_en` y `accion` obligatorios).
- **Índice:** `{ 'revision.estado': 1, creado_en: -1 }`, para filtrar la bandeja por estado y listar lo más reciente primero.

**Anular sin borrar (24/12/2026).** `ANULADO` es un valor más de los dos `enum` de `revision` (sin campos, índices ni `required` nuevos, así que no hay migración). La anulación es un solo `findOneAndUpdate` que filtra por dueño y estado no final, de modo que si supervisión cierra el reporte a la vez, gana uno de los dos:

```js
db.reportes_ciudadanos.findOneAndUpdate(
  { _id: id, usuario_id: yo, 'revision.estado': { $nin: ['ATENDIDO', 'DESCARTADO', 'ANULADO'] } },
  { $set: { 'revision.estado': 'ANULADO', 'revision.revisor_id': null, 'revision.actualizado_en': ahora },
    $unset: { 'revision.motivo': '', foto: '' },
    $push: { 'revision.historial': { $each: [ { estado: 'ANULADO', revisor_id: null, en: ahora } ], $slice: -20 } } }
)
```

- Los archivos de la foto se borran de GridFS por `metadata.reporte_id`.
- El resumen (`$facet`) los excluye con `{ 'revision.estado': { $ne: 'ANULADO' } }` y los cuenta aparte; el conteo de ciudadanos distintos (HyperLogLog y su equivalente en MongoDB) también los excluye.
- **Edición concurrente:** la API calcula una `version` del contenido editable (no se guarda) y la escritura filtra por los mismos valores leídos, así que supervisión no cierra un reporte que cambió mientras lo miraba.
- **Auditoría:** `reporte.editado` (nombres de los campos, sin valores), `reporte.foto_quitada` y `reporte.anulado` (estado anterior), sin identificador de la persona.
- **Volver atrás:** el validador anterior no admite `ANULADO` y rechazaría cambios sobre un documento anulado; antes de desplegar se respalda la colección.

**Cambio del validador y copia de seguridad.** `aplicarEsquema` ejecuta `collMod` con el `$jsonSchema` nuevo cada vez que arranca `inspection-service`. Los tres primeros campos se añadieron como opcionales, sin `required` nuevo, así que no hizo falta migrar. Antes de aplicarlo se exportó la colección completa (98 documentos) a `docker-data/respaldos/reportes_ciudadanos-20261220-171814.archive` (25 KB; la carpeta `docker-data/` está fuera de git), y se comprobó que la copia se restaura: 98 documentos en una base temporal, ya borrada. Hoy, con el servicio reconstruido, la colección tiene el validador nuevo, 98 documentos y ninguno con `revision` (aún no se ha revisado ninguno). Para volver atrás:

```powershell
docker cp docker-data\respaldos\reportes_ciudadanos-20261220-171814.archive mongo1:/tmp/r.archive
docker exec mongo1 mongorestore --port 27018 --archive=/tmp/r.archive --drop --nsInclude 'inspection_db.reportes_ciudadanos'
```

`mongorestore` recrea también el validador y los índices guardados en la copia (el anterior). Para revisarla antes, se restaura a otra base con `--nsFrom 'inspection_db.reportes_ciudadanos' --nsTo 'vt_prueba.reportes_ciudadanos'`. Un `collMod` posterior al arrancar `inspection-service` vuelve a poner el validador nuevo, así que antes de volver atrás hay que usar la imagen anterior del servicio.

**Campo `ubicacion_aproximada` (21/12/2026).** Cuarto campo opcional, `{ bsonType: 'bool' }` dentro del mismo `$jsonSchema`; no se añadió ningún `required` ni se endureció otra cosa (`additionalProperties: false` ya estaba). Se aplicó con el mismo `collMod` de `aplicarEsquema` al reconstruir `inspection-service`. Antes se exportó la colección (104 documentos) a `docker-data/respaldos/reportes_ciudadanos-20261221-123741.archive` (28 KB) y se comprobó que se restaura: 104 documentos en una base temporal, ya borrada. Hoy la colección sigue con 104 documentos y el validador acepta el campo; el procedimiento para volver atrás es el de arriba, con ese archivo. El gateway no cambió: las rutas y roles de revisión son los mismos.

Pruebas: `ms3 …/test/revision.e2e-spec.ts` (permisos, transiciones, motivos, concurrencia, documentos sin `revision`), `ms3 …/test/ubicacion-aproximada.e2e-spec.ts` (el campo en `POST`, `PUT`, `mios` y revisión; ausente = false; el validador de Mongo) y, en el gateway, `roles-revision.e2e-spec.ts`.

## 4. PostgreSQL

### 4.1 `auth_db`

Migración con **Flyway**: `ms1-auth/src/main/resources/db/migration/V1__usuario.sql`.

```sql
CREATE TABLE usuario (
    id            BIGSERIAL PRIMARY KEY,
    nombre        VARCHAR(120) NOT NULL,
    email         VARCHAR(160) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    rol           VARCHAR(20)  NOT NULL
                  CHECK (rol IN ('TECNICO', 'SUPERVISOR', 'ADMIN', 'CIUDADANO')),
    zona_id       VARCHAR(64),             -- las zonas son de tag-service: sin FK
    activo        BOOLEAN      NOT NULL DEFAULT TRUE,
    creado_en     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
```

`zona_id` no tiene clave foránea a propósito: la zona vive en la base de otro servicio. Solo se guarda el hash de la contraseña. Después, `password_hash` pasó a ser opcional para quien entra con Google, y una restricción cuida la regla: sin contraseña hace falta `google_sub` y un rol que no sea `ADMIN` (`V4__personal_con_google.sql`).

![ERD de auth_db](evidencias/bd/pg_auth_db_erd.png)

*`auth_db`: la tabla `usuario` y el historial de Flyway.*

### 4.2 `tag_db` (PostGIS)

Migraciones con **TypeORM**, que se ejecutan al arrancar (`migrationsRun: true`, `synchronize: false`): `1765600000000-Inicial.ts`, `1765700000000-Lote.ts` y `1766400000000-Instalacion.ts`. La extensión PostGIS la instala `infra/postgres/init-dbs.sh`.

| Tabla | Clave primaria | Clave foránea | Geometría |
|---|---|---|---|
| `zona` | `id VARCHAR(64)` | — | `geom geometry(Polygon, 4326)`, `CHECK (ST_IsValid(geom))` |
| `objeto_campo` | `id UUID` | `zona_id → zona(id)` | `ubicacion geometry(Point, 4326)` |
| `etiqueta` | `id UUID` | `objeto_id → objeto_campo(id)` | — |
| `lote_qr` | `id UUID` (del panel) | — | — |
| `movimiento_objeto` | `id UUID` (del teléfono) | `objeto_id → objeto_campo(id)`, en cascada | `ubicacion`, `ubicacion_anterior` |

```sql
CREATE INDEX zona_geom_idx ON zona USING GIST (geom);
CREATE INDEX objeto_campo_ubicacion_idx ON objeto_campo USING GIST (ubicacion);
CREATE INDEX objeto_campo_zona_idx ON objeto_campo (zona_id);
-- Una sola etiqueta activa por objeto y canal
CREATE UNIQUE INDEX etiqueta_activa_idx ON etiqueta (objeto_id, canal) WHERE activa;
CREATE UNIQUE INDEX etiqueta_uid_idx ON etiqueta (uid_fisico) WHERE uid_fisico IS NOT NULL;

-- Lote.ts
ALTER TABLE zona ADD COLUMN lote VARCHAR(32);
ALTER TABLE objeto_campo ADD COLUMN lote VARCHAR(32);
```

Los tipos, estados y canales se restringen con `CHECK` (`OVITRAMPA`, `PUNTO_CRITICO`, `VIVIENDA`; `SIN_INSTALAR`, `ACTIVO`, `INACTIVO`, `RETIRADO`; `NFC`, `QR`).

`Instalacion.ts` permite que una ovitrampa exista sin ubicación y lo limita con un `CHECK` que depende del estado, de modo que la base (no solo el código) impide una trampa activa sin lugar:

```sql
CHECK (CASE estado
  WHEN 'SIN_INSTALAR' THEN tipo = 'OVITRAMPA' AND ubicacion IS NULL AND zona_id IS NULL
  WHEN 'RETIRADO'     THEN (ubicacion IS NULL) = (zona_id IS NULL)
  ELSE ubicacion IS NOT NULL AND zona_id IS NOT NULL
END)
```

El historial (`movimiento_objeto`) guarda la zona como texto, sin clave foránea, para no impedir el borrado de zonas. La instalación bloquea la fila (`SELECT … FOR UPDATE`): con dos teléfonos a la vez gana uno. En MongoDB, el validador de `trampas` suma `instalada_en` opcional.

![ERD de tag_db](evidencias/bd/pg_tag_db_erd.png)

*`tag_db` antes de la instalación por QR: `zona` 1-N `objeto_campo` 1-N `etiqueta`, más la tabla `migrations` de TypeORM. La imagen no incluye `lote_qr` ni `movimiento_objeto`.*

**Limitación de las zonas cantonales.** Las 14 zonas `canton-…` son una referencia aproximada de OpenStreetMap (© colaboradores de OpenStreetMap, ODbL), **no los límites oficiales**. Cerca de un borde, la asignación de cantón puede ser errónea. Ver [ARQUITECTURA.md](ARQUITECTURA.md), sección 4.

## 5. Cómo reproducir las evidencias

Con el stack levantado (`docker compose up -d --build`), los datos de demostración se siembran con:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 resembrar
```

Requisitos y detalle en [DATOS-DEMO.md](DATOS-DEMO.md). Guía de las capturas de Redis: [evidencias/redis-estructuras.md](evidencias/redis-estructuras.md). Las cifras de una captura nueva pueden diferir según la fecha final; con `-FechaFin` se repite una fecha concreta.

## 6. Nota sobre el origen de los datos

- **Simulados:** las inspecciones y los conteos de huevos de la demostración, con `lote: "datos-demo"`. En `conteos_huevos` llevan `origen: "SIMULADO"` y en `inspection_db`, `simulado: true`. No describen la situación real de ningún lugar.
- **Simulados:** toda la base `vectortrack_geolab` (`source: "SIMULADO"`) y los reportes ciudadanos de la demostración.
- **Reales:** los casos semanales de dengue (OpenDengue y MSP), con su fuente y licencia; ver [fase5/FUENTES.md](fase5/FUENTES.md). El clima y el índice de El Niño también provienen de fuentes públicas.
- **Reales y oficiales:** los límites de cantón y parroquia, del Ministerio de Gobierno (CONALI, CC BY 4.0).
- **Reales, sin licencia declarada:** las parroquias urbanas de la Prefectura de El Oro (`parroquias_urbanas`), usadas como información pública (LOTAIP 2023) y citando la fuente.
- Puede haber registros de pruebas manuales anteriores **sin** la marca `lote`; el borrado de la demostración no los toca.

## 7. Correspondencia con el sílabo

Bases de Datos No Estructuradas, UTMACH, periodo 2026-2. Estado: **Cubierto** (está en el código o en la documentación del repositorio), **Parcial** o **No cubierto** (con la propuesta para cubrirlo). Las rutas `ms…` son carpetas de `servicios/`.

### 7.1 Unidad I: introducción a NoSQL

| Tema | Dónde se cumple en AEDEX | Evidencia | Estado |
|---|---|---|---|
| Relacional vs. NoSQL | PostgreSQL para maestros; MongoDB y Redis para el resto (secciones 1 a 4) | `pg_tag_db_erd.png`, `mongo_arbol_bases.png` | Cubierto |
| Ventajas y desventajas de NoSQL | Tabla siguiente | Secciones 2 y 3 | Cubierto |
| Teorema CAP | `docker-compose.yml`, `infra/mongo/init-replica.js` | Tabla CAP; falta la prueba de caída | Parcial |

**Relacional frente a NoSQL en este proyecto**

| Aspecto | PostgreSQL | MongoDB | Redis |
|---|---|---|---|
| Modelo | Tablas y claves foráneas | Documentos | Clave-valor con estructuras |
| Esquema | Fijo, con migraciones | Flexible; aquí con `$jsonSchema` donde importa | Sin esquema |
| Relaciones | `JOIN` e integridad referencial | Documento embebido o referencia por UUID (`$lookup`) | No tiene |
| Ventaja usada | Consistencia de los maestros | Inspección completa en un documento, geoconsultas, agregación | Latencia baja, TTL, operaciones atómicas |
| Desventaja asumida | Cambiar el esquema exige migración | Sin claves foráneas entre colecciones; copias de lectura que actualizar por eventos | La memoria es el límite; las claves se diseñan a mano |

**Teorema CAP.** Ante una partición de red, un sistema distribuido debe elegir entre consistencia (C) y disponibilidad (A).

| Motor | Despliegue en AEDEX | Posición | Por qué |
|---|---|---|---|
| MongoDB `rs0` | 3 nodos, un primario | **CP** | Solo el primario acepta escrituras. La partición que queda sin mayoría no puede elegir primario y deja de escribir: se sacrifica disponibilidad para no divergir. El código usa los valores por defecto de lectura y escritura del driver. |
| PostgreSQL | 1 nodo | No aplica (en la clasificación clásica, «CA») | Sin réplicas no hay partición entre nodos; si el nodo cae, no hay disponibilidad. |
| Redis | 1 nodo, AOF + RDB | No aplica tal como está desplegado | Un solo nodo. Con réplicas asíncronas se inclinaría a disponibilidad y podría perder escrituras ya confirmadas. |

Entre servicios, las copias de lectura (`trampas`, `zonas`, `conteos_huevos`) tienen **consistencia eventual**: se actualizan por eventos.

### 7.2 Unidad II: sistemas de gestión NoSQL

| Tema | Dónde se cumple en AEDEX | Evidencia | Estado |
|---|---|---|---|
| Tipos de bases NoSQL | Documental (MongoDB) y clave-valor (Redis); columnar y grafos solo se comparan | Tabla siguiente | Parcial |
| MongoDB | `ms3-inspecciones`, `ms4-notificaciones`, `ms5-epi`, `ms6-datos`, `ms7-ml` | Sección 3 | Cubierto |
| Redis | `ms0-gateway`, `ms2` a `ms7` | Sección 2 | Cubierto |
| Cassandra, CouchDB, Neo4j, Firebase | No se usan | Justificación siguiente | No cubierto en código |

| Base | Tipo | ¿En AEDEX? | Motivo |
|---|---|---|---|
| MongoDB | Documental | Sí | Documentos con subdocumentos, índices 2dsphere, agregación, time-series, GridFS y change streams en un solo motor. |
| Redis | Clave-valor | Sí | Sorted sets, sets, HyperLogLog, streams y Lua para ranking, cobertura, eventos y límites. |
| Cassandra | Columnar (wide-column) | No | Destaca con escrituras masivas en muchos nodos y tablas diseñadas por consulta. El volumen del proyecto no lo pide y aquí se necesitan agregaciones y geoconsultas variadas. |
| CouchDB | Documental | No | Su fuerte es la replicación multimaestro para trabajar sin conexión. La app resuelve eso con una cola en el teléfono y un UUID que evita duplicados. |
| Neo4j | Grafos | No | Las relaciones son poco profundas (zona, objeto, etiqueta); no hay recorridos de grafo. |
| Firebase (Firestore) | Documental gestionado | No | Es un servicio en la nube; el proyecto corre entero con `docker compose` y herramientas gratuitas, con los datos bajo control propio. |

Estas razones son decisiones de diseño, no mediciones comparativas. Para cubrir las marcas no usadas se puede añadir un anexo de investigación o la exposición del grupo, sin incorporarlas al sistema.

### 7.3 Unidad III: MongoDB

| Tema | Dónde se cumple en AEDEX | Evidencia | Estado |
|---|---|---|---|
| Instalar MongoDB y cliente gráfico | Imagen `mongo:8` en `docker-compose.yml`; se usa **Compass** (no Robo3T) | `mongo_arbol_bases.png` | Cubierto |
| Conexión y comandos de ayuda | `ms3-inspecciones/src/mongo/base-datos.ts`; no hay uso de `db.help()` | Captura propuesta | Parcial |
| Crear bases y colecciones | `ms3 …/mongo/esquema.ts` (`createCollection`), `ms5 …/Conteos.java`, `ms6 …/almacen.go`. La base se crea sola con la primera colección | `mongo_datos_colecciones.png` | Cubierto |
| Insertar, buscar, editar (`$set`), borrar documentos | `ms3 …/inspecciones.service.ts`, `reportes.service.ts`, `eventos/publicador.ts` | Tabla de operadores | Cubierto |
| Borrar base de datos y `pretty()` | No están en el código (`pretty` es de la consola) | Ejemplo en 7.5 | No cubierto |
| Documentos embebidos y subdocumentos | `inspecciones`: `gps`, `validacion`, `formulario`; `conteos_huevos`: `meta` | `mongo_conteos_huevos_docs.png` | Cubierto |
| `$push`, `$inc` sobre documentos | `$push` solo como acumulador en `$group` (`Conteos.java`); `$inc` no se usa | Ejemplo en 7.5 | No cubierto |
| Borrar en subdocumentos (`$pull`, `$unset`) | No está en el código | Ejemplo en 7.5 | No cubierto |
| Operadores y consultas | Tabla de operadores | `mongo_pipeline_ipo.png` | Parcial |
| Expresiones regulares (`$regex`) | No se usa | Ejemplo en 7.5 | No cubierto |
| Agregación | `ms5 Conteos.pipeline`, `ms6 PipelineRanking`, `GET /api/inspecciones/mias/resumen` | `mongo_pipeline_ipo.png` | Cubierto |
| Map-Reduce | No se usa (obsoleto) | Ejemplo en 7.4 | No cubierto en código |
| Índices | Sección 3.1; `explain()` en [evidencias/explain-inspecciones.md](evidencias/explain-inspecciones.md) [evidencias/geobase.md](evidencias/geobase.md) y [evidencias/parroquias.md](evidencias/parroquias.md) | Tablas antes y después | Cubierto |
| GridFS | Buckets `fs` y `fotos_reportes`; `GET /api/inspecciones/:id/fotos/:fotoId` | Captura propuesta | Cubierto (falta captura) |
| Replicación | Replica set `rs0` de 3 nodos | Captura propuesta de `rs.status()` | Cubierto (falta captura) |
| Sharding | No implementado | Propuesta en 7.6 | No cubierto |

**Notación de punto.** Se usa para consultar e indexar dentro de subdocumentos: `meta.zona_id` y `meta.objeto_id` en `conteos_huevos`, y `$formulario.huevos` en el resumen del técnico.

```javascript
db.conteos_huevos.find({ 'meta.zona_id': 'sim-machala-centro' })   // consulta de consola
db.conteos_huevos.createIndex({ 'meta.zona_id': 1, timestamp: 1 }, { name: 'zona_fecha' })  // Conteos.java
```

**Operadores y consultas que sí están en el código**

| Operación | Uso real | Archivo |
|---|---|---|
| Rango («between») | `timestamp: { $gte: desde, $lt: hasta }` | `ms3 …/inspecciones.service.ts` (`listar`) |
| `$in` | `'meta.zona_id': { $in: zonaIds }`; `orden: { $in: semanas }` | `ms5 Conteos.java`, `ms6 almacen.go` |
| `updateMany` | `update_many({'_id': {'$ne': version}}, {'$set': {'activo': False}})` (PyMongo) | `ms7-ml/app/almacen.py` |
| `updateOne` + `$set` | `{ $set: { sincronizado: true } }` | `ms3 …/eventos/publicador.ts` |
| `findOneAndUpdate` con `upsert` | Copia de lectura de `trampas` | `ms3 …/trampas/consumidor.ts` |
| `findOneAndDelete` | Borrar un reporte propio | `ms3 …/reportes.service.ts` |
| `deleteMany` | Borrar el lote de demostración | `ms3 …/demo/sembrar.ts`, `ms4 …/alertas.service.ts` |
| `countDocuments` | Total del listado paginado | `ms3 …/inspecciones.service.ts`, `ms4 …/alertas.service.ts` |
| `sort`, `skip`, `limit` | `.sort({ timestamp: -1, _id: 1 }).skip(…).limit(…)` | `ms3 …/inspecciones.service.ts` |
| `distinct` | Ovitrampas visitadas y ciudadanos únicos | `cobertura.service.ts`, `participacion.service.ts` |

### 7.4 Map-Reduce y su equivalente con `aggregate`

AEDEX **no usa** `mapReduce`: está obsoleto desde MongoDB 5.0 y el pipeline de agregación lo sustituye. Ejemplo didáctico sobre una colección de práctica con tres documentos inventados (probado en un MongoDB 8 desechable, nunca sobre datos del proyecto):

```javascript
use practica
db.ejemplo_conteos.insertMany([
  { meta: { zona_id: 'z-a' }, huevos: 12, notas: [{ tipo: 'agua' }, { tipo: 'larvas' }] },
  { meta: { zona_id: 'z-a' }, huevos: 0, notas: [] },
  { meta: { zona_id: 'z-b' }, huevos: 7, notas: [] }
])

// Map-Reduce (obsoleto)
db.ejemplo_conteos.mapReduce(
  function () { emit(this.meta.zona_id, this.huevos) },
  function (zona, valores) { return Array.sum(valores) },
  { out: { inline: 1 } }
)

// Equivalente con aggregate
db.ejemplo_conteos.aggregate([
  { $group: { _id: '$meta.zona_id', value: { $sum: '$huevos' } } }
])
```

Ambos devuelven `z-a: 12` y `z-b: 7` (el orden puede variar).

### 7.5 Temas no cubiertos por el código: ejemplos de práctica

**No forman parte de AEDEX.** Son consultas de consola sobre la base `practica` del ejemplo anterior, para hacer la demostración en clase sin tocar datos reales:

```javascript
db.ejemplo_conteos.find({ 'meta.zona_id': { $regex: '^z-', $options: 'i' } }).pretty()
db.ejemplo_conteos.updateOne({ 'meta.zona_id': 'z-b' }, { $push: { notas: { tipo: 'agua' } }, $inc: { huevos: 1 } })
db.ejemplo_conteos.updateMany({}, { $pull: { notas: { tipo: 'larvas' } } })   // borrar en subdocumentos
db.help()
db.dropDatabase()   // solo en `practica`: comprobar antes con `db` en qué base se está
```

### 7.6 Replicación frente a sharding

- **Replicación (implementada):** `rs0` mantiene tres copias completas de los datos. Da disponibilidad y tolerancia a fallos; no reparte la carga de escritura.
- **Sharding (no implementado):** reparte los documentos entre fragmentos según una *shard key*. Con el volumen actual no hace falta.

**Propuesta para `inspecciones`: `{ zona_id: 1, objeto_id: 1 }`.**

- Las consultas por zona (con o sin trampa) van solo a los fragmentos que la contienen.
- `objeto_id` da cardinalidad suficiente para dividir una zona grande; `zona_id` solo tendría pocos valores y produciría fragmentos que no se pueden partir.
- No es monótona, a diferencia de `timestamp`, que concentraría las inserciones nuevas en un fragmento.
- **Coste:** las consultas que solo filtran por `_id`, `tecnico_id` u `objeto_id` irían a todos los fragmentos.
- **Riesgo a resolver antes:** en una colección fragmentada MongoDB solo garantiza el `_id` único por fragmento. Hoy la app evita duplicados con el `_id` (UUID del teléfono): el código busca primero por `_id`, pero dos reenvíos simultáneos con distinta `zona_id` (trampa reasignada entre ambos) podrían guardarse dos veces.

Para `conteos_huevos` la opción equivalente sería `{ 'meta.zona_id': 1, 'meta.objeto_id': 1 }`.

### 7.7 Unidad IV: Node.js y MongoDB

| Tema | Dónde se cumple en AEDEX | Estado |
|---|---|---|
| Proyecto Node y dependencias | `ms3-inspecciones/package.json` y `ms4-notificaciones/package.json` (NestJS 11, driver oficial `mongodb` 6; sin Mongoose) | Cubierto |
| Conexión a MongoDB | `ms3 …/mongo/base-datos.ts`, `ms4 …/mongo.ts` (`new MongoClient(uri).connect()`; la URI viene del entorno) | Cubierto |
| Servidor web | `ms3 …/main.ts` (`NestFactory.create`, `app.listen`) | Cubierto |
| Modelos, controladores y rutas | Tipos en `dominio.ts`, validación con DTO y `$jsonSchema`, controladores `*.controller.ts` | Cubierto |
| Cliente RESTful | App móvil (`movil/src/app/cola/api-inspecciones.ts`), panel (`web/src/app/core/inspecciones-api.ts`), `scripts/demo-inspeccion.ps1` | Cubierto |
| CRUD: POST, GET, PUT, DELETE | Tabla siguiente | Cubierto |

Todas las rutas pasan por el gateway (puerto 8080) y exigen JWT.

| Verbo | Endpoint | Operación en MongoDB |
|---|---|---|
| POST | `/api/inspecciones` | `insertOne` en `inspecciones` + GridFS; 201 si es nueva, 200 si es reenvío |
| GET | `/api/inspecciones` | `find` con filtros, `sort`, `skip`, `limit` y `countDocuments` |
| GET | `/api/inspecciones/mias/resumen` | `aggregate` |
| GET | `/api/inspecciones/:id/fotos/:fotoId` | `findOne` y descarga de GridFS |
| GET | `/api/trampas`, `/api/trampas/cercanas` | `find`; `$near` |
| POST | `/api/inspecciones/reportes` | `insertOne` en `reportes_ciudadanos` |
| GET | `/api/inspecciones/reportes/mios` | `find` y `sort` |
| PUT | `/api/inspecciones/reportes/:id` | `findOneAndUpdate` con `$set` (solo el propio, sin `upsert`); reemplaza `tipo_criadero` y `ubicacion`, y acepta `canton` y `publicar_foto`; 409 si ya está `ATENDIDO` o `DESCARTADO` |
| DELETE | `/api/inspecciones/reportes/:id` | `findOneAndDelete` (solo el propio) |
| DELETE | `/api/inspecciones/reportes/mios` | Borra todos los propios, uno a uno |
| GET, PATCH | `/api/inspecciones/revision`, `/resumen`, `/:id/foto`, `/:id` (SUPERVISOR y ADMIN) | Ver la sección 3.4 |
| GET | `/api/notificaciones`, `/api/notificaciones/umbrales` (ms4) | `find` y `countDocuments` en `alertas`; umbrales de la configuración |

El `PUT` (`ms3 …/reportes/reportes.service.ts`) permite al ciudadano corregir un reporte suyo. Es un reemplazo completo de lo editable: exige `tipo_criadero` y `ubicacion` (más `canton` y `publicar_foto`, opcionales) y rechaza cualquier otro campo (400).

```js
db.reportes_ciudadanos.findOneAndUpdate(
  { _id: id, usuario_id: usuarioId },
  { $set: { tipo_criadero, ubicacion: { type: "Point", coordinates: [lng, lat] } } },
  { returnDocument: "after" }
)
```

- **Permisos:** solo CIUDADANO, comprobado en el gateway y en el servicio. El filtro incluye `usuario_id`, así que un reporte ajeno responde 404, igual que uno inexistente.
- **Idempotencia:** no guarda la hora de la edición; repetir la petición deja el mismo documento.
- **Derivados:** no cambia `usuario_id` ni `creado_en`, de los que depende el HyperLogLog de participación, ni consume cupo diario.
- **Privacidad:** la ubicación se redondea a unos 100 m, como en el alta.

El resto de actualizaciones son internas, disparadas por eventos o change streams. Las inspecciones no son editables: ya generaron eventos, conteos y alertas. tag-service tiene `PATCH`, pero escribe en PostgreSQL.

## 8. Capturas adicionales sugeridas

Para guardar en `docs/evidencias/bd/`. **Antes de capturar, ocultar la cabecera `Authorization`, los tokens, las firmas de etiquetas y las cadenas de conexión**; usar cuentas y datos de demostración.

| Archivo | Qué mostrar | Tema |
|---|---|---|
| `mongo_rs_status.png` | `rs.status()` con un PRIMARY y dos SECONDARY | Replicación, CAP |
| `mongo_failover_primario.png` | `rs.status()` tras detener el primario: hay otro elegido y el sistema sigue | CAP (es lo que falta) |
| `mongo_gridfs_files.png` | `inspection_db.fs.files` con `metadata` | GridFS |
| `mongo_gridfs_chunks.png` | `inspection_db.fs.chunks` | GridFS |
| `mongo_indices_inspecciones.png` | Pestaña **Indexes** de `inspecciones` | Índices |
| `mongo_explain_ixscan.png` | **Explain Plan** de una consulta con `IXSCAN` | Índices |
| `mongo_documento_inspeccion.png` | Un documento con `gps`, `validacion` y `formulario` desplegados | Embebidos, notación de punto |
| `mongo_validacion_rechazo.png` | Inserción inválida rechazada (código 121), en la base de prueba | Validación |
| `mongo_consultas_operadores.png` | Consulta con `$in`, rango y orden en Compass | Operadores |
| `mongo_mapreduce_practica.png` | Ejemplo de 7.4 en `practica`: Map-Reduce y `aggregate` | Agregación |
| `mongo_practica_subdocumentos.png` | Ejemplo de 7.5: `$regex`, `$push`, `$pull` | Subdocumentos |
| `redis_memoria_hll.png` | `MEMORY USAGE` y `PFCOUNT` del HyperLogLog | Redis |
| `apidog_post_inspeccion.png` | POST con respuesta 201 y reenvío con 200 | CRUD |
| `apidog_get_inspecciones.png` | GET con filtros y `X-Total-Count` | CRUD |
| `apidog_put_reporte.png` | PUT de un reporte propio con respuesta 200; repetido, devuelve lo mismo | CRUD |
| `apidog_delete_reporte.png` | DELETE de un reporte propio con respuesta 204 | CRUD |
| `apidog_get_notificaciones.png` | GET de alertas (ms4) | CRUD |
