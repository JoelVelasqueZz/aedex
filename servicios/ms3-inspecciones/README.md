# inspection-service

Recibe las inspecciones de campo, las valida y publica `inspection.created`. NestJS + driver oficial de MongoDB (replica set `rs0`, base `inspection_db`) + Redis Streams. En el host: `http://localhost:8083`.

## API

Todas, salvo `/health`, exigen el JWT de auth-service con rol `TECNICO`, `SUPERVISOR` o `ADMIN`.

| Método y ruta | Qué hace |
|---|---|
| `POST /api/inspecciones` | Registra una inspección. Multipart: `datos` (JSON) y hasta 4 fotos en `fotos` (se admite también `foto`). |
| `GET /api/inspecciones?objeto_id=&zona_id=&tipo=&desde=&hasta=&pagina=&tamano=&mias=&con_foto=` | Inspecciones, de la más reciente a la más antigua. Todo es opcional; sin parámetros, las 100 últimas. `desde` incluida, `hasta` excluida; `tamano` máximo 100. El total del filtro va en la cabecera `X-Total-Count`. **TECNICO recibe solo las suyas** (los parámetros de técnico se ignoran); SUPERVISOR y ADMIN, todas, o las propias con `mias=true`. |
| `GET /api/inspecciones/mias/resumen` | Conteos del propio técnico: `{hoy, semana, total, positivas, huevos}`. Día y semana (desde el lunes) en hora de Ecuador. |
| `GET /api/inspecciones/:id/fotos/:fotoId?mini=` | Foto guardada en GridFS. TECNICO solo las de sus inspecciones (404 en las demás). Con `mini=true`, una versión de 320 px hecha al momento. Va con `Cache-Control: no-store`. |
| `GET /api/asignaciones` · `PUT /api/asignaciones/:tecnicoId` | SUPERVISOR o ADMIN. Parroquias de cada técnico; `{parroquias: [códigos]}` sustituye la lista (400 si un código no existe) y queda en `auditoria`. |
| `GET /api/asignaciones/mias` | Solo TECNICO. Las suyas. No limita qué puede ver o registrar. |
| `POST /api/inspecciones/reportes` | Solo CIUDADANO. Reporte de un criadero. Multipart: `datos` (`{id, tipo_criadero, ubicacion:{lat,lng}}`) y `foto` opcional. 201 nuevo, 200 reenvío, 409 id ajeno, 413 foto de más de 5 MB, 415 no es imagen, 429 límite del día, 503 sin Redis. |
| `GET /api/inspecciones/reportes/mios` | Solo CIUDADANO. Sus 100 reportes más recientes, con `estado` (RECIBIDO si nunca se revisó), `motivo` (uno de la lista) y `actualizado_en`; nunca el revisor ni el historial. Cada uno trae `version` (huella de lo que se puede editar; no se guarda). |
| `GET /api/inspecciones/reportes/:id` · `GET …/:id/foto` | Solo CIUDADANO. El detalle y la foto de uno propio; 404 si es ajeno o no existe. |
| `POST /api/inspecciones/reportes/:id/anular` | Solo CIUDADANO. **No borra:** pone `revision.estado = ANULADO`, lo anota en el historial, borra la foto y deja de contarlo. 200 (también al repetir); 409 con `estado_actual` si ya está ATENDIDO o DESCARTADO; 404 si es ajeno. No devuelve cupo diario ni se puede deshacer. |
| `DELETE /api/inspecciones/reportes/:id/foto` | Solo CIUDADANO. Quita solo la foto de uno propio, mientras no esté cerrado (200; 409; 404). |
| `PUT /api/inspecciones/reportes/:id` | Solo CIUDADANO. Corrige uno propio. JSON `{tipo_criadero, ubicacion:{lat,lng}}` (obligatorios; reemplazo completo) más `canton` y `publicar_foto` opcionales; la foto, la fecha y el autor no cambian. No consume cupo. Repetirlo deja el mismo documento. 200 con el reporte; 400 si falta un campo, es inválido o sobra alguno; 404 si es ajeno o no existe (no crea); **409 si ya está ATENDIDO, DESCARTADO o ANULADO**, con `estado_actual`. Admite `version` (opcional): si el reporte cambió desde que se leyó, 409, salvo que se pida justo lo guardado (un reintento). Si estaba POR_CORREGIR, vuelve a RECIBIDO. |
| `GET /api/inspecciones/revision?estado=&canton=&tipo=&antes=&limite=` | SUPERVISOR o ADMIN. Bandeja de reportes, lo más reciente primero, sin decir quién reportó. `{items, siguiente}`; `siguiente` es el cursor (`antes`) de la página que sigue. |
| `GET /api/inspecciones/revision/resumen` | SUPERVISOR o ADMIN. Conteos por estado (todos, también con 0), tipo, cantón y día (14 días, hora de Ecuador), más los recibidos hace más de 48 h. Los anulados no entran en ninguna de esas cifras: van aparte en `anulados`. |
| `GET /api/inspecciones/revision/:id/foto` | SUPERVISOR o ADMIN. La foto del reporte. La ve siempre el equipo de revisión, también si la persona marcó «No publicar mi foto» (eso solo frena un uso público futuro). Queda en `auditoria` (`reporte.foto_vista`). |
| `PATCH /api/inspecciones/revision/:id` | SUPERVISOR o ADMIN. `{estado_esperado, estado, motivo?, version?}`. Solo transiciones válidas (RECIBIDO y EN_REVISION → ATENDIDO, DESCARTADO o POR_CORREGIR; POR_CORREGIR → ATENDIDO o DESCARTADO; los dos finales no cambian). El motivo es **solo uno de la lista de ese estado** (nunca texto libre): POR_CORREGIR → TIPO_NO_COINCIDE, UBICACION_DUDOSA; DESCARTADO → FOTO_NO_CLARA, NO_ES_CRIADERO, DUPLICADO, FUERA_DE_EL_ORO; ATENDIDO → VISITADO, RESUELTO_POR_EL_HOGAR; RECIBIDO y EN_REVISION no llevan. 409 con `estado_actual` si otra persona ya lo cambió o la persona lo anuló; con `version`, también si la persona cambió su contenido (la respuesta trae el `reporte` de ahora). Nadie puede poner ANULADO desde aquí. |
| `DELETE /api/inspecciones/reportes/:id` | Solo CIUDADANO. Borra uno propio y su foto (204; 404 si es ajeno o no existe). |
| `DELETE /api/inspecciones/reportes/mios` | Solo CIUDADANO. Borra todos los suyos (`{borrados}`). |
| `GET /api/trampas?zona_id=&tipo=&estado=` | Trampas de la copia de lectura (por defecto `ACTIVO`). |
| `GET /api/trampas/ultimas-lecturas` | TECNICO, SUPERVISOR o ADMIN (el gateway lo abre solo a ellos). Una fila por ovitrampa activa: `{objeto_id, nombre, zona_id, ultima_lectura}` (ISO o `null` si nunca se leyó), las nunca leídas primero y luego las más antiguas. Solo cuenta inspecciones de tipo OVITRAMPA. Las instaladas por QR traen además `instalada_en`, para contar desde la instalación si nunca se leyeron. **Sin autor ni resultado**: nada de quién ni de cuántos huevos. |
| `GET /api/trampas/zonas` | Zonas que tienen trampas activas. |
| `GET /api/trampas/cercanas?lng=&lat=&radio=` | Trampas cercanas (`$near`, radio en metros, 200 por defecto). |
| `GET /health` | Ping a MongoDB y Redis. |
| `GET /api/trampas/cobertura?semana=` | ADMIN, SUPERVISOR o TECNICO. Ovitrampas activas y visitadas en la semana, total y por zona. Semana `AAAA-SS`: la actual (por defecto) o una de las 4 anteriores. |
| `POST /api/trampas/cobertura/reconstruir` | Solo ADMIN. Rehace los sets desde MongoDB (503 sin Redis). |
| `GET /api/inspecciones/participacion?semana=` | ADMIN o SUPERVISOR. Ciudadanos distintos que reportaron: semana, anterior y últimas 4. |
| `POST /api/inspecciones/participacion/reconstruir` | Solo ADMIN. Rehace los HyperLogLog (503 sin Redis o sin clave). |

`datos`:

```json
{
  "id": "uuid generado en el teléfono",
  "objeto_id": "uuid de la trampa",
  "firma": "parámetro s de la URL de la etiqueta",
  "canal": "NFC | QR | MANUAL",
  "timestamp": "2026-12-14T14:42:00Z",
  "gps": { "lat": -3.2581, "lng": -79.9554, "precision": 8 },
  "formulario": { "estado": "CON_AGUA | SECA", "huevos": 12, "observaciones": "opcional" },
  "capturada_offline": false
}
```

Cada foto (4 como máximo) es JPEG, PNG o WebP de hasta 5 MB; se comprueban sus primeros bytes y deben coincidir con el tipo declarado.

| Respuesta | Motivo |
|---|---|
| 201 | Inspección nueva. |
| 200 | Reenvío del mismo `id`: devuelve la guardada, sin duplicar. |
| 400 | Datos o foto inválidos. |
| 403 | Firma de etiqueta inválida (o rol sin permiso). |
| 409 | Trampa desconocida o no `ACTIVO`; `id` de otro técnico. |
| 413 | Foto de más de 5 MB. |
| 422 | Fuera de la geocerca (30 m), hora futura o de más de 7 días. |
| 503 | tag-service no responde: reintentar. |

El canal `MANUAL` no lleva firma (`validacion.firma_ok: false`, `manual: true`), pero sí exige geocerca.

## Geobase (datos simulados)

Laboratorio geográfico en una base aparte, `vectortrack_geolab`, del mismo replica set. **Todo es simulado** (`source: "SIMULADO"`): 5 barrios de Machala con polígonos aproximados dibujados a mano (no son límites oficiales), 300 viviendas, 25 ovitrampas y 12 focos (cada uno en una ovitrampa, con fecha y huevos). No lee ni escribe `inspection_db`.

Al arrancar, el servicio crea las colecciones con su `$jsonSchema` y sus índices, pero no siembra. Con el stack arriba:

```powershell
docker compose exec inspection-service node dist/geolab/sembrar.js
```

La siembra es idempotente (semilla y `_id` fijos) y, antes de escribir, comprueba en MongoDB que los barrios no se toquen y que cada punto caiga en exactamente uno; si no, aborta sin cambiar nada. `area_km2` es una aproximación (proyección equirectangular local), válida para una zona pequeña como Machala; no es un cálculo geodésico.

Solo lectura, con el mismo JWT, pero **solo `SUPERVISOR` y `ADMIN`** (un `TECNICO` recibe 403). Las respuestas llevan `simulado: true`, `source` y `aviso` (las JSON, además, `datos`).

| Método y ruta | Qué hace |
|---|---|
| `GET /api/geolab/ovitrampas/cercanas?lng=&lat=&limite=&radio=` | Ovitrampas más cercanas con `distancia_m` (`$geoNear`; 5 por defecto). |
| `GET /api/geolab/focos/:id/viviendas?radio=` | Viviendas a visitar alrededor de un foco (200 m por defecto, máximo 1000). |
| `GET /api/geolab/intervencion?radio=` | Lo mismo para los 12 focos, con las viviendas únicas y las repetidas. |
| `GET /api/geolab/barrios/densidad?desde=&hasta=` | Por barrio: viviendas, ovitrampas, ovitrampas con focos, focos y huevos, también por km². El periodo (ISO 8601) es opcional. |
| `GET /api/geolab/barrios/en-punto?lng=&lat=` | Barrio que contiene el punto (`$geoIntersects`), o `datos: null`. |
| `GET /api/geolab/geojson?capas=&barrio=&desde=&hasta=&huevos_min=&huevos_max=` | `FeatureCollection` para Leaflet (todas las capas por defecto). Los filtros son opcionales: `barrio` recorta los puntos (los polígonos van siempre), las fechas y los huevos recortan focos y ovitrampas. Cada ovitrampa trae `focos` y `huevos` del periodo. 400 si el rango está al revés. |

Evidencia de índices y consultas: [docs/evidencias/geobase.md](../../docs/evidencias/geobase.md).

Con los [datos de demostración](../../docs/DATOS-DEMO.md) la geobase pasa a cubrir varios cantones (campo `canton`; `GET /api/geolab/intervencion` admite `canton=`). El comando de arriba la devuelve a la de Machala.

## Parroquias

`parroquias` (64 límites oficiales, CONALI) se carga al arrancar desde `datos/parroquias.json.gz`, sin duplicar. Cada ovitrampa recibe su `parroquia_id` con `$geoIntersects`. `parroquias_urbanas` es opcional: sale de `datos/urbanas-prefectura/` (Prefectura de El Oro, LOTAIP 2023) y se apaga con `PARROQUIAS_URBANAS=no`; sin ella todo funciona igual con las 64.

| Método y ruta | Quién | Qué hace |
|---|---|---|
| `GET /api/parroquias` | Personal | Lista por cantón, con las urbanas dentro de su cabecera y las fuentes. |
| `GET /api/parroquias/geojson` | Personal | Contornos simplificados para dibujar. |
| `GET /api/parroquias/resumen?desde=&hasta=` | `SUPERVISOR`, `ADMIN` | Ovitrampas, lecturas y huevos por parroquia. |
| `GET /api/geolab/intervenciones?desde=&hasta=` | `SUPERVISOR`, `ADMIN` | Intervenciones **simuladas**. |

**Asignación inicial.** `node dist/asignaciones/inicial.js` propone las parroquias de cada técnico según sus visitas de demostración y con `--aplicar` las guarda. No cambia a quien ya tiene una ni toca otros datos.

Trampas, inspecciones y revisión de reportes admiten `parroquia=` (código oficial o urbano). Fuentes: [FUENTES.md](../../docs/fase5/FUENTES.md); evidencia: [parroquias.md](../../docs/evidencias/parroquias.md).

## Vista pública

Sin sesión, solo lectura y sin parámetros (`src/publico/`):

| Método y ruta | Qué devuelve | Caché en Redis |
|---|---|---|
| `GET /api/publico/mapa` | Nivel de huevos por cantón y parroquia en las 4 últimas semanas cerradas. **Datos simulados.** | `cache:publico:mapa:{semana}`, 10 min |
| `GET /api/publico/contornos` | Límites de las 64 parroquias oficiales, a 4 decimales | `cache:publico:contornos`, 1 h |

Nunca salen cifras, puntos, reportes ni personas. Una parroquia con menos de 5 ovitrampas leídas dice lo mismo que una sin datos; el cantón suma todas. Si Redis falla, responde desde MongoDB.

## Eventos

- Consume `eventos:tags` (grupo `inspection-service`, desde el inicio del stream) y mantiene `trampas`. Confirma con `XACK` después de guardar; lo que falla se reclama con `XAUTOCLAIM` y a la quinta entrega va a `eventos:tags:dlq`.
- Publica `inspection.created` en `eventos:inspecciones` con `inspeccion_id`, `objeto_id`, `zona_id`, `tipo`, `huevos` y `timestamp` (y `lote` en los datos de demostración). `inspecciones.sincronizado` es `false` hasta que el evento está en el stream: lo dispara un change stream y un barrido recoge lo pendiente. La entrega es **al menos una vez**, así que los consumidores deduplican por `inspeccion_id`.

## Cobertura y participación en Redis

Claves derivadas `activas:{zona}`, `visitadas:{zona}:{semana}` y `activos:ciudadanos:{semana}`; MongoDB manda. Con Redis caído las consultas responden desde MongoDB (`calculado_con: "mongodb"`) y las inspecciones siguen entrando. Detalle en [ARQUITECTURA.md](../../docs/ARQUITECTURA.md#6-redis-a-fondo).

## Variables de entorno

`PARTICIPACION_HMAC_SECRET` (opcional, 32 bytes o más): HMAC del id de usuario antes de `PFADD`. Sin ella la participación sale de MongoDB.

`INSPECTION_MONGO_URI`, `JWT_SECRET`, `REDIS_PASSWORD` y, opcionales, `PARROQUIAS_URBANAS` (`si` o `no`), `INSPECTION_DB_NAME`, `GEOLAB_DB_NAME` (`vectortrack_geolab`; no puede ser la de inspecciones), `TAG_SERVICE_URL`, `GEOCERCA_METROS` (30), `MAX_DIAS_OFFLINE` (7), `REPORTES_LIMITE_USUARIO_DIA` (10) `REPORTES_LIMITE_IP_DIA` (30; en desarrollo, 1000) y `TRUST_PROXY_HOPS` (1; 2 en producción, detrás de Caddy). Ver `.env.example`.

`tipo_criadero`: `LLANTA`, `TANQUE`, `RECIPIENTE`, `MACETA_O_FLORERO`, `BOTELLA_O_LATA`, `CANALETA` u `OTRO`. Las fotos se guardan re-codificadas a JPEG, sin EXIF (GPS incluido), y la ubicación con 3 decimales.

## Limitaciones

- MongoDB corre sin autenticación: "base propia" es una convención, no un permiso. Activarla exige un keyfile para el replica set.
- Los rechazos del guard (401/403 por token o rol) y los de tamaño de archivo (413) no quedan en `auditoria`.
- La geocerca no descuenta la precisión que reporta el GPS.
- El límite por IP sale de `X-Forwarded-For` (ver «La IP del cliente» en ARQUITECTURA.md). El puerto 8083 expuesto es solo de desarrollo: quien llega directo puede inventar la IP.

## Probar

Desde la raíz, en PowerShell (usa Testcontainers, no toca los datos reales):

```powershell
docker run --rm -v "${PWD}/servicios/ms3-inspecciones:/app" -v vectortrack-inspection-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
```

Recorrido completo contra el stack levantado (crea datos de demostración):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/demo-inspeccion.ps1
```

`mongodb` está fijado en la serie 6: la 7 falla dentro de Jest.
