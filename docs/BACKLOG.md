# Pendientes

- [ ] **Antes de hacer público el repositorio:** quitar o parametrizar (por ejemplo, desde `.env`) las contraseñas de las cuentas de demostración de `scripts/demo-inspeccion.ps1`. Ya están en la historia de git, así que quitarlas del archivo no las borra de commits anteriores: hay que dejar de usarlas o reescribir la historia antes de publicar.
- [x] **Cierre de la fase 4:** actualizar `CLAUDE.md` y `docs/PROGRESO.md`.

## Panel web

- [ ] El historial de una ovitrampa muestra «Usuario 4» en vez del nombre: tag-service solo guarda `usuario_id` (`movimiento_objeto`) y el panel no lo traduce (`ficha-ovitrampa.ts`). Los nombres son de auth-service: resolverlo por su API, sin leer su base. Visto el 22/12/2026.
- [ ] **Prioridad alta:** línea de tiempo semanal con histograma en el mapa.
- [ ] **Antes de la defensa, en una rama aparte:** el mapa base no pasa a OpenStreetMap cuando Stadia rechaza las teselas. Visto el 22/12/2026 en `https://aedex.app/mapa` sin el dominio autorizado: se veían las imágenes «401 Invalid Authentication» y no salía el aviso de respaldo. Causa probable (sin comprobar): el 401 trae una imagen válida, así que Leaflet lanza `tileload` y no `tileerror`, que es lo único que cuenta `fondo()` (`web/src/app/features/mapa/dibujo.ts`). Empezar por una prueba que reproduzca ese caso (401 con imagen) y falle, y después corregirlo.
- [x] **Hito H6 (instalación por QR):** «Sin lecturas» del Resumen muestra solo zonas con ovitrampas activas, según la cobertura.
- [ ] Paleta de comandos (Ctrl K).
- [ ] Cierre por inactividad: que mover el ratón cuente como actividad, con límite de frecuencia, para que la sesión no se cierre mientras se proyectan las Alertas.
- [ ] Cierre por inactividad: al hacer clic en el fondo del diálogo el foco sale de él; corregirlo para que Escape y Tab sigan funcionando.
- [ ] Fase 4c: cambiar contraseña y ver las sesiones activas desde Ajustes (requiere auth-service).

## Instalación de ovitrampas por QR: pendiente de verificar

Probado en producción el 22/12/2026 con la APK de producción en un teléfono: instalar por QR (precisión 11,8 m), rechazo a 46 m («máximo 30 m») y aceptación entre 7 y 15 m.

No darlo por hecho: lo siguiente **no se ha probado**.

- [ ] La hoja de etiquetas impresa: que cada QR mida unos 40 mm y se lea desde el papel.
- [ ] La vuelta atrás a la versión anterior después de haber instalado trampas (ver [DESPLIEGUE.md](DESPLIEGUE.md#actualizar-a-la-instalación-por-qr)).

Límites conocidos:

- [ ] `GET /api/trampas` entrega como máximo 500 trampas activas: con más, la app y el mapa no las ven todas.
- [ ] Si Redis falla al instalar, la trampa queda guardada pero inspection-service no se entera (no hay outbox). Un `PATCH` vacío del objeto la vuelve a publicar.

## App de campo

- [ ] La app muestra «Todo enviado a las 13:30» a la vez que «1 inspección rechazada». Visto el 22/12/2026 en producción, en un teléfono.
- [ ] La cola muestra una instalación hecha sin red con el identificador («Trampa b82ce188») en vez del código (OV-0002), **también después de enviada**. El nombre se fija al encolar (`instalacion.page.ts`), cuando el teléfono no sabe el código (el QR solo lleva identificador y firma), y «Enviadas» copia ese mismo nombre (`sincronizador.ts`) aunque el servidor ya lo haya respondido. Visto el 22/12/2026 en un teléfono.
- [ ] Sin conexión, «Hoy» apila dos avisos y el rojo «No se pudo enviar. Se reintentará solo» alarma sin motivo: no se perdió nada. Visto el 22/12/2026 en un teléfono. Causa probable (sin comprobar): el teléfono tiene red pero no llega al servidor, así que la app no se considera sin conexión y muestra a la vez el error de la ruta y el del envío.
- [ ] Parpadeo de color entre la pantalla de inicio y la app: un instante en negro (tema oscuro) o en blanco (tema claro) antes del primer pintado. Visto el 22/12/2026 en el emulador con Android 15, en arranque en frío. Poner `android:windowBackground` en `AppTheme.NoActionBar` no lo cambia. Causa probable (sin comprobar): la vista web antes de pintar la página. No se comparó con la APK anterior a los iconos nuevos. En una sola de las pasadas en oscuro se vio además un fotograma claro, que no se repitió.

## Fase 4c (requiere backend)

Lo que Ajustes, Alertas e Inspecciones no pueden hacer solo con el panel:

- [ ] Cambiar contraseña.
- [ ] Sesiones activas, con opción de revocar.
- [ ] 2FA.
- [ ] Registro de actividad propio y, para ADMIN, el de todos.
- [ ] Exportar y eliminar mis datos.
- [ ] `GET /api/notificaciones`: filtros `regla`, `desde`, `hasta` y varias severidades a la vez (hoy tipo y fechas se filtran en el navegador sobre las 1.000 más recientes).
- [ ] `GET /api/inspecciones`: parámetro `orden` (fecha, tipo, huevos, zona); hoy solo por fecha descendente.

## Extras (sin implementar, por orden de prioridad)

1. Refresh token rotativo
2. 2FA (TOTP y aprobación con número)
3. Login con Google
4. Módulo ciudadano
5. Cambiar contraseña
6. Bloqueo con huella o PIN
7. ~~Cerrar por inactividad~~ Hecho en el panel (A1, IamCris0; PR 1)
8. Eliminar cuenta
9. Idioma
10. Sesiones activas
11. Registro de auditoría

## ml-service: activación de modelos (pendiente, requiere permiso)

Visto el 21/12/2026 en una instalación nueva: se activó un modelo entrenado antes de cargar las gacetas, con El Oro `SIN_DATOS`, y el siguiente, que sí lo pronosticaba, quedó «guardado sin activar». `mejora` (`servicios/ms7-ml/app/entrenamiento.py`) compara solo las filas compartidas y no mira cuántas provincias tienen pronóstico. Mientras no se corrija, seguir el orden de carga de [DESPLIEGUE.md](DESPLIEGUE.md) y comprobar con `scripts/verificar-pronostico.sh`.

## Seguridad de las imágenes (visto el 21/12/2026 con Trivy 0.76.2)

Ninguno se usa tal como está montado; revisar al volver a escanear.

- [ ] Spring Boot 3.5 ya no publica parches gratuitos. Quedan dos críticas de `spring-webmvc` 6.2 (`XsltView` y SSE, que auth y epi no usan) que solo se arreglan en Spring 7: migrar ms1 y ms5 a Spring Boot 4.
- [ ] Driver `mongodb` 6 en ms3 y ms4: la crítica afecta solo a `mongodb+srv`. El 7 rompe las pruebas con Jest.
- [ ] `nginx` del panel: la versión la fija `nginxinc/nginx-unprivileged`; las críticas son de correo, HTTP/2 y HTTP/3, y solo recibe HTTP/1.1 de Caddy. Se cierra al subir la imagen base.
- [ ] Sin efecto: `tar` del `npm` incluido en las imágenes Node (no se ejecuta), `pebble` en las imágenes Java y paquetes de Debian sin arreglo publicado en ml-service.
- [ ] Altas con arreglo que no se subieron: `pgjdbc` 42.7.11 en ms1 (solo con TLS, que la red interna no usa), `golang.org/x/net` en ms6 (solo habla con fuentes públicas) y las de `caddy:2-alpine`, que es la imagen más reciente.
