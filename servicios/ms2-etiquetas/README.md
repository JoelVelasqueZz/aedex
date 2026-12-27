# tag-service

Zonas (polígonos PostGIS), objetos de campo (`OVITRAMPA`, `PUNTO_CRITICO`, `VIVIENDA`) y etiquetas NFC/QR firmadas con HMAC. Node 24, NestJS 11, PostgreSQL + PostGIS (base `tag_db`), Redis Streams.

## Seguridad

Valida el JWT de auth-service con el mismo `JWT_SECRET` (HS256), sin consultar su base. Lectura: `ADMIN`, `SUPERVISOR`, `TECNICO`. Escritura: `ADMIN`, `SUPERVISOR`. `CIUDADANO` no tiene acceso. `/health` es público.

## Endpoints (prefijo `/api`)

| Método | Ruta | Escritura |
|---|---|---|
| GET | `/zonas`, `/zonas/:id` | |
| POST, PATCH | `/zonas`, `/zonas/:id` (publica `zona.updated`) | sí |
| GET | `/objetos?zona_id=&tipo=&estado=`, `/objetos/:id` | |
| POST, PATCH | `/objetos`, `/objetos/:id` (publica `tag.registered`) | sí |
| POST | `/objetos/:id/etiquetas` `{ "canal": "NFC" }` → `url`, `firma`, `qr_png_base64` | sí |
| POST, GET | `/objetos/lotes` (crea ovitrampas `SIN_INSTALAR` con su QR) | sí |
| GET | `/objetos/lotes/:id/qr.pdf`, `/objetos/:id/qr.pdf` | sí |
| POST | `/objetos/:id/instalacion` | solo `TECNICO` |
| POST | `/objetos/:id/reubicacion` | sí |
| GET | `/objetos/:id/movimientos` | sí |
| GET | `/objetos/instalaciones`: quién instaló cada ovitrampa, cuándo y dónde | sí |
| GET | `/etiquetas/:id/qr.png` | |
| PATCH | `/etiquetas/:id` `{ uid_fisico, bloqueada, activa }` | sí |
| POST | `/etiquetas/verificar` `{ objeto_id, firma }` → `{ valida, objeto }` | |

- Geometrías en GeoJSON con coordenadas `[longitud, latitud]`. Si un objeto llega sin `zona_id`, se asigna la zona que contiene su ubicación (`ST_Covers`); si llega con una, la ubicación debe caer dentro.
- Instalación y reubicación: `{id, firma, gps: {lat, lng, precision}, capturado_en, capturado_offline}`; precisión máxima `INSTALACION_PRECISION_MAX_M` (15). Detalle en [ARQUITECTURA.md](../../docs/ARQUITECTURA.md#instalación-de-ovitrampas-por-qr).
- Estados del objeto: `SIN_INSTALAR`, `ACTIVO`, `INACTIVO`, `RETIRADO`. No hay borrado: retirar es pasar a `RETIRADO`, y un objeto retirado ya no se modifica.
- URL a grabar: `TAG_BASE_URL/{uuid}?s={firma}`, con firma `HMAC-SHA256(TAG_HMAC_SECRET, uuid)` en base64url. El servicio no arranca si esa URL pasaría de 100 caracteres. `vt.ec` es un dominio de ejemplo: poner uno propio antes de grabar etiquetas reales.
- Una etiqueta bloqueada no se puede desbloquear. Al crear otra del mismo canal, la anterior queda inactiva.
- Como la firma depende solo del UUID, una etiqueta copiada se invalida retirando el objeto o cambiando `TAG_HMAC_SECRET`.

## Eventos

| Stream | Evento | Campos |
|---|---|---|
| `eventos:tags` | `tag.registered` | `objeto_id`, `nombre`, `zona_id`, `tipo`, `estado`, `ubicacion` (GeoJSON), `timestamp` |
| `eventos:zonas` | `zona.updated` | `zona_id`, `nombre`, `parroquia`, `geom` (GeoJSON), `timestamp` |

Se publican después de guardar. Si Redis falla, la operación queda guardada y el error se registra en el log (sin outbox todavía).

## Zonas cantonales

```powershell
docker compose exec tag-service node dist/cantones/cli.js
```

Crea o pone al día las 14 zonas `canton-…`, el respaldo donde no hay una zona más pequeña, y publica `zona.updated` de cada una. Se puede repetir: no duplica, y responde `{ creadas, actualizadas, sin_cambios }`. Deshace los cambios hechos a mano en esas 14 zonas.

Límites oficiales del Ministerio de Gobierno (CONALI, CC BY 4.0), simplificados; ver [FUENTES.md](../../docs/fase5/FUENTES.md#límites-cantonales-y-parroquiales).

## Datos de demostración

`node dist/demo/cli.js sembrar|borrar|estado` (lo usa `scripts/datos-demo.ps1`; ver [DATOS-DEMO.md](../../docs/DATOS-DEMO.md)). Lo sembrado lleva `lote` en `zona` y `objeto_campo`, y los eventos lo repiten; `borrar` publica `demo.borrado` en `eventos:zonas`.

## Variables

Ver [.env.example](../../.env.example): `TAG_DB_*`, `JWT_SECRET`, `REDIS_PASSWORD`, `TAG_HMAC_SECRET` (mínimo 32 bytes), `TAG_BASE_URL`, `INSTALACION_PRECISION_MAX_M`.

## Pruebas

Desde la raíz del repositorio, en PowerShell. Usa Postgres y Redis reales con Testcontainers; no necesita Node instalado:

```powershell
docker run --rm -v "${PWD}/servicios/ms2-etiquetas:/app" -v vectortrack-tag-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
```

Una sola prueba: cambiar `npm test` por `npx jest src/etiquetas/firma.service.spec.ts` o `npx jest -t "flujo completo"`.
