# Progreso de la Fase 3 (inspection-service y app móvil)

Para retomar: leer este archivo, [ARQUITECTURA.md](ARQUITECTURA.md) y CLAUDE.md. **H1 a H4 están en `main`. Parado a la espera de confirmación para empezar la app móvil.**

| Hito | Contenido | Estado |
|---|---|---|
| H1 | Esqueleto de inspection-service, colecciones con `$jsonSchema`, índices, compose | Hecho |
| H2 | Copia de lectura `trampas` desde `tag.registered`, reintentos, DLQ, `GET /api/trampas` | Hecho |
| H3 | `POST /api/inspecciones`, GridFS, auditoría, `inspection.created` | Hecho |
| H4 | Evidencias `explain()` y validación en `docs/evidencias/` | Hecho |
| H5 | App móvil: base, login, guard por rol, ruta del día | Pendiente |
| H6 | Lectura de etiqueta (QR, NFC tras interfaz, manual) y formulario | Pendiente |
| H7 | Cola offline, sincronización, `cap add android` + `cap sync`, guía del APK | Pendiente |
| H8 | CLAUDE.md, ARQUITECTURA.md, README de la app y aceptación final | Pendiente |

## Decisiones tomadas

- `_id` de la inspección = UUID del cliente (idempotencia: 201 nueva, 200 reenvío).
- `sincronizado` significa "evento publicado" (outbox con change stream y barrido).
- Canal `MANUAL` sin firma pero con geocerca.
- Sin cambios en auth-service ni tag-service; la app usará el proxy de Angular (navegador) y `CapacitorHttp` (Android) porque auth-service no tiene CORS.
- Pedido por el usuario: `cap add android` y `cap sync` hechos y guía del APK con Android Studio; documentar también `npm install` + `ionic serve` con el Node del equipo; validar la foto por sus primeros bytes (hecho).

## Probado (H1–H4)

- 37 pruebas en `services/inspection-service` (unitarias y e2e con Testcontainers de Mongo y Redis; tag-service simulado).
- `scripts/demo-inspeccion.ps1` contra el stack real: login, ovitrampa y QR en tag-service, 201 y 200 en el reenvío, documento, foto y auditoría en Mongo, evento en el stream.
- `explain()` en el replica set real.

## No probado

- Caída del primario del replica set con el servicio en marcha.
- Caída de Redis mientras se registran inspecciones (el barrido de pendientes solo se probó reiniciando el servicio).
- Reinicio de tag-service o su indisponibilidad en el stack real (sí con el simulado).
- Escaneo de un QR con cámara y cualquier cosa de la app móvil.

## A resolver en H5

`tag.registered` no lleva el nombre del objeto, así que `trampas` no lo tiene. Para mostrar nombres en la ruta del día, la app tendría que pedirlos a `GET /api/objetos` de tag-service (no requiere cambiar ningún servicio).
