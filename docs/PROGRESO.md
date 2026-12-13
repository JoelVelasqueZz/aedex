# Progreso de la Fase 3 (inspection-service y app móvil)

Para retomar: leer este archivo, [ARQUITECTURA.md](ARQUITECTURA.md) y CLAUDE.md. **La Fase 3 está terminada (H1 a H8). H1 a H4 están en `main`; H5 a H8 esperan confirmación para el commit.**

| Hito | Contenido | Estado |
|---|---|---|
| H1 | Esqueleto de inspection-service, colecciones con `$jsonSchema`, índices, compose | Hecho |
| H2 | Copia de lectura `trampas` desde `tag.registered`, reintentos, DLQ, `GET /api/trampas` | Hecho |
| H3 | `POST /api/inspecciones`, GridFS, auditoría, `inspection.created` | Hecho |
| H4 | Evidencias `explain()` y validación en `docs/evidencias/` | Hecho |
| H5 | App móvil: base, login, guard por rol, ruta del día | Hecho |
| H6 | Lectura de etiqueta (QR, NFC tras interfaz, manual) y formulario | Hecho |
| H7 | Cola offline, sincronización, `cap add android` + `cap sync`, guía del APK | Hecho |
| H8 | CLAUDE.md, ARQUITECTURA.md, PROGRESO.md y recorrido de aceptación | Hecho |

## Decisiones tomadas

- `_id` de la inspección = UUID del cliente (idempotencia: 201 nueva, 200 reenvío).
- `sincronizado` significa "evento publicado" (outbox con change stream y barrido).
- Canal `MANUAL` sin firma pero con geocerca.
- Sin cambios en auth-service. auth-service no tiene CORS: la app usa el proxy de Angular (navegador) y `CapacitorHttp` (Android).
- `tag.registered` lleva `nombre` (cambio mínimo en tag-service) y `trampas` lo guarda, para mostrar nombres sin llamar a tag-service. Las trampas anteriores se completan con un `PATCH` vacío del objeto.
- App zoneless (Angular 22, Ionic 9, Capacitor 9). La ruta del día se guarda en el teléfono para trabajar sin señal. Un rechazo inmediato se corrige en el formulario; uno posterior queda en «Pendientes».
- Con el token vencido y sin red se permite seguir capturando; el envío pide login.
- El proxy de desarrollo no reenvía cookies: las de otros proyectos en `localhost` provocaban un 400 en el login (cabeceras de más de 8 KB).
- En navegadores de escritorio la app se dibuja dentro de un marco de teléfono (tomado de la práctica de lugares turísticos); en el dispositivo ocupa toda la pantalla.

## Aceptación

Recorrido del 13/12/2026 contra el stack levantado con `docker compose up -d --build`, con la app servida por `npx ionic serve`: login del técnico, ruta del día, URL de la etiqueta de `OV-DEMO` pegada, dentro de la geocerca, con foto. Resultado: documento en `inspecciones` (`firma_ok: true`, canal `QR`), foto en GridFS, `inspeccion.creada` en `auditoria` e `inspection.created` en `eventos:inspecciones`. El GPS fue simulado y la foto se eligió como archivo.

Pruebas en la misma fecha: inspection-service 38, tag-service 8, app 47 (Vitest) y 3 del proxy (`node:test`); `ng build` y `cap sync` correctos.

Para repetirlo:

```powershell
docker compose up -d --build
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts/demo-inspeccion.ps1
```

```powershell
cd apps/mobile; npm install; npx ionic serve
```

Abrir `http://localhost:8100`, entrar con el técnico del script, «Leer etiqueta», pegar la URL que imprimió, poner la ubicación `-3.2581, -79.9554` en las herramientas del navegador, añadir foto y guardar.

## Limitaciones conocidas

- El token de sesión (y la cola de inspecciones) se guardan sin cifrar en el dispositivo.
- La CLI de Capacitor 9 requiere Node 24; con Node 22 `cap sync` se hace con Docker (ver `apps/mobile/README.md`).
- En Android el mensaje de permiso de ubicación denegado puede llegar en inglés.
- NFC solo tiene la interfaz; no hay plugin conectado.
- La ruta del día son todas las trampas activas, filtradas por zona: no hay asignación por técnico (`ruta:{tecnicoId}:{fecha}` de Redis no está implementada).
- El formulario no captura `paleta_cambiada`, que aparece en el documento de ejemplo de ARQUITECTURA.md.
- MongoDB corre sin autenticación.

## No probado

- Compilar el APK (no hay SDK de Android instalado) ni nada en emulador o teléfono: `CapacitorHttp` con `FormData`, permisos, lector nativo, cámara y GPS reales.
- Escaneo de un QR con cámara (el navegador de pruebas la bloquea).
- En pantalla: cierre de sesión por 401, pantalla «sin acceso» y reintentar o descartar en «Pendientes» (la lógica sí tiene pruebas).
- Arranque desde cero con volúmenes vacíos; el recorrido usó el stack con datos.
- Caída del primario del replica set, caída de Redis durante un registro y caída de tag-service en el stack real (sí con el simulado).
- Pruebas de auth-service: no se tocó.
