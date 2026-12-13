# inspection-service

Recibe las inspecciones de campo, las valida y publica `inspection.created`. NestJS + driver oficial de MongoDB (replica set `rs0`, base `inspection_db`) + Redis Streams. En el host: `http://localhost:8083`.

## API

Todas, salvo `/health`, exigen el JWT de auth-service con rol `TECNICO`, `SUPERVISOR` o `ADMIN`.

| Método y ruta | Qué hace |
|---|---|
| `POST /api/inspecciones` | Registra una inspección. Multipart: `datos` (JSON) y `foto` opcional. |
| `GET /api/inspecciones?objeto_id=&zona_id=` | Últimas 100 inspecciones. |
| `GET /api/inspecciones/:id/fotos/:fotoId` | Foto guardada en GridFS. |
| `GET /api/trampas?zona_id=&tipo=&estado=` | Trampas de la copia de lectura (por defecto `ACTIVO`). |
| `GET /api/trampas/zonas` | Zonas que tienen trampas activas. |
| `GET /api/trampas/cercanas?lng=&lat=&radio=` | Trampas cercanas (`$near`, radio en metros, 200 por defecto). |
| `GET /health` | Ping a MongoDB y Redis. |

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

La foto es JPEG, PNG o WebP de hasta 5 MB; se comprueban sus primeros bytes y deben coincidir con el tipo declarado.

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

## Eventos

- Consume `eventos:tags` (grupo `inspection-service`, desde el inicio del stream) y mantiene `trampas`. Confirma con `XACK` después de guardar; lo que falla se reclama con `XAUTOCLAIM` y a la quinta entrega va a `eventos:tags:dlq`.
- Publica `inspection.created` en `eventos:inspecciones` con `inspeccion_id`, `objeto_id`, `zona_id`, `tipo`, `huevos` y `timestamp`. `inspecciones.sincronizado` es `false` hasta que el evento está en el stream: lo dispara un change stream y un barrido recoge lo pendiente. La entrega es **al menos una vez**, así que los consumidores deduplican por `inspeccion_id`.

## Variables de entorno

`INSPECTION_MONGO_URI`, `JWT_SECRET`, `REDIS_PASSWORD` y, opcionales, `INSPECTION_DB_NAME`, `TAG_SERVICE_URL`, `GEOCERCA_METROS` (30), `MAX_DIAS_OFFLINE` (7). Ver `.env.example`.

## Limitaciones

- MongoDB corre sin autenticación: "base propia" es una convención, no un permiso. Activarla exige un keyfile para el replica set.
- Los rechazos del guard (401/403 por token o rol) y los de tamaño de archivo (413) no quedan en `auditoria`.
- La geocerca no descuenta la precisión que reporta el GPS.

## Probar

Desde la raíz, en PowerShell (usa Testcontainers, no toca los datos reales):

```powershell
docker run --rm -v "${PWD}/services/inspection-service:/app" -v vectortrack-inspection-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
```

Recorrido completo contra el stack levantado (crea datos de demostración):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/demo-inspeccion.ps1
```

`mongodb` está fijado en la serie 6: la 7 falla dentro de Jest.
