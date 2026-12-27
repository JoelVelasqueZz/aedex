# Progreso de la Fase 3 (inspection-service y app móvil)

**Lo último (26/12/2026): [Fotos, técnicos y roles](#fotos-técnicos-y-roles-26122026-rama-featurefotos-asignacion), al final de este archivo. Empezar por ahí.**

Para retomar: leer este archivo, [ARQUITECTURA.md](ARQUITECTURA.md) y CLAUDE.md. **La Fase 3 está terminada (H1 a H8). Todo está en `main`.**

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

## Fase 3c: rediseño de la app móvil

Hechos H1 (tokens, Inter local, login), H2 (pestañas y Perfil), H3 (Hoy), H4 (leer etiqueta), H5 (formulario), H6 (estado de sincronización y confirmación) y H7 (esqueletos, errores y modo demostración). Sin cambios en los servicios ni en los contratos de API. Capturas en `docs/capturas/fase3c/`. 104 pruebas de Vitest y 4 del proxy.

- El estado «Visitada» es **local al teléfono**: se anota en el dispositivo, por usuario y por día, al guardar una inspección. No viene del servidor, así que otro teléfono no lo ve y se pierde al borrar los datos de la app. «Rechazada» sale de la cola local.
- La **asignación de rutas por técnico** (`ruta:{tecnicoId}:{fecha}` en Redis) queda para la **Fase 4b**; hasta entonces «Hoy» muestra todas las trampas activas.
- Los nombres de zona salen de `GET /api/zonas` de tag-service (puerto 8082), que la app no usaba antes.
- El **modo demostración** (Perfil) es todo del cliente: 12 trampas simuladas y rotuladas, cuyas inspecciones nunca llegan al servidor, y un interruptor que simula estar sin señal. Sigue haciendo falta iniciar sesión de verdad. Una de las trampas (OV-D04) se rechaza a propósito.
- **Sin probar:** APK, cámara y GPS de un teléfono, vibración, NFC (no hay plugin), `CapacitorHttp` hacia tag-service en Android y la fuente Inter en el WebView. Las pruebas en navegador usaron cámara y GPS simulados.
- Observado: el lector web (ZXing) no leyó una copia digital perfecta del QR de demostración a 320 px y sí a 240 px. No se ha probado con una cámara real.

## Fase 3d: Ajustes y detalles de la app móvil

Hechos H1 (tema Sistema/Claro/Oscuro aplicado antes del primer pintado), H2 (pantalla Ajustes desde Perfil), H3 (pulidos de la 3c) y H4 (pruebas, mediciones y capturas). Sin cambios en los servicios, los contratos de API ni las dependencias. Detalle en el [README de la app](../movil/README.md#ajustes).

- El **modo demostración** pasó de Perfil a Perfil → Ajustes.
- La tarjeta de error del formulario se actualiza al corregir los campos; los mensajes van en lenguaje claro y de «tú».
- «Todo enviado» aparece sobre la barra de título y ya no tapa la lista.
- La ruta vacía sin conexión ahora lo dice y ofrece reintentar.
- En el marco de teléfono de escritorio no se muestran barras de desplazamiento, así el contenido y el encabezado terminan en el mismo borde.
- Medido en el navegador: contraste AA en claro y oscuro, con texto Normal y Grande (mínimo 5,13), y margen lateral de 16 px.
- 128 pruebas de Vitest y 4 del proxy; `ng build` sin avisos. Capturas en `docs/capturas/fase3d/`.
- **Sin probar:** compilar el APK y el plugin Java de ajustes del sistema; en un teléfono, la barra de estado, el botón de permisos, la vibración, «Solo Wi-Fi», el tema del sistema en el WebView y la pantalla de arranque en oscuro; la preferencia «reducir movimiento» de un sistema real (sí con pruebas); en pantalla, el error «No se pudo cargar la ruta».

## Fase 3b: geobase con MongoDB (datos simulados)

Se hizo después de la 3d. Base aparte `vectortrack_geolab`; detalle en el [README de inspection-service](../servicios/ms3-inspecciones/README.md#geobase-datos-simulados) y evidencia en [evidencias/geobase.md](evidencias/geobase.md).

Hechos H1 (colecciones con `$jsonSchema` y siembra reproducible), H2 (índices 2dsphere y consultas), H3 (`explain` sin y con índice), H4 (`/api/geolab/…` y GeoJSON) y H5 (pruebas). inspection-service: 62 pruebas (38 anteriores y 24 nuevas).

- Todo es **simulado**: los barrios son polígonos dibujados a mano, no límites oficiales.
- `barrio_id` se calcula al sembrar con `$geoIntersects`; el índice `{barrio_id:1}` sirve a las consultas por barrio y **no** mejora la densidad, que lee todos los documentos.
- `area_km2` es una aproximación válida para una zona pequeña.
- **Sin probar:** el GeoJSON en la app o en un panel web (el panel no existe), la siembra con `npm run geolab:sembrar` fuera de Docker, y el arranque desde cero con volúmenes vacíos. Con pocos cientos de documentos los tiempos son casi 0 ms; la diferencia en tiempo solo se ve en la copia x100.

## Fase 4c (H4c): identidad visual del panel

Solo `web`. Un archivo de tokens con dos temas y escalas de letra y espacios ([DISENO.md](DISENO.md)), barra superior, mapa a pantalla completa con riel y un panel a la vez ([MAPA.md](MAPA.md)), Resumen semanal, login, Ajustes y componentes comunes. En desarrollo el panel llama a `/api` en su origen y `ng serve` lo reenvía al gateway.

## Fase 4, H5: Alertas, Inspecciones, gráficos y Ajustes del panel

Solo `web`, sin cambios en los servicios ni dependencias nuevas. Alertas paginadas y en vivo por SSE (sustituye el sondeo de 60 s), Inspecciones con CSV, tres gráficos en el Resumen y perfil e importar/exportar preferencias en Ajustes. Detalle en el [README del panel](../web/README.md). 221 pruebas de Angular y 19 de `node:test`.

Comprobado en el navegador contra el stack real: alerta en vivo en el contenedor nginx (8088), reconexión tras detener `notification-service` sin repetidas, `Authorization` y `Last-Event-ID` sin token en la URL, cierre del flujo al cerrar sesión, tabla a 800 px sin desbordar la página e importación de preferencias.

**Qué no se pudo probar:**

| Qué | Por qué | Con qué se cuenta |
|---|---|---|
| Sonido de alerta | Chrome sin interfaz no lo reproduce | Pruebas de `Sonido` y del contador |
| Cierre del flujo al vencer el token | Habría que esperar a que venza | Pruebas con reloj simulado |
| Alertas críticas reales | La demostración tiene una sola ovitrampa por zona | Datos interceptados solo en el navegador |
| Paginación y filtros de inspecciones y alertas en vivo | Pocas filas en los datos de demostración | Pruebas con la API simulada |
| Varias fotos o fotos reales | La demostración solo tiene una imagen de 1×1 | Carga, error y liberación probadas |
| Descarga del CSV y del JSON al disco | El navegador automatizado no guarda archivos | Se comprobó el contenido generado |
| Lectores de pantalla y teléfonos | No hay | Roles, etiquetas y descripciones revisados en el DOM |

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
cd movil; npm install; npx ionic serve
```

Abrir `http://localhost:8100`, entrar con el técnico del script, «Leer etiqueta», pegar la URL que imprimió, poner la ubicación `-3.2581, -79.9554` en las herramientas del navegador, añadir foto y guardar.

## Limitaciones conocidas

- La cola de inspecciones y los borradores se guardan sin cifrar en el dispositivo. La sesión va cifrada en Android (si el almacén de claves del teléfono no arranca, el plugin la guarda sin cifrar) y sin cifrar en el navegador.
- La CLI de Capacitor 9 requiere Node 24; con Node 22 `cap sync` se hace con Docker (ver `movil/README.md`).
- En Android el mensaje de permiso de ubicación denegado puede llegar en inglés.
- NFC solo tiene la interfaz; no hay plugin conectado.
- La ruta del día son todas las trampas activas, filtradas por zona: no hay asignación por técnico (`ruta:{tecnicoId}:{fecha}` de Redis no está implementada).
- El formulario no captura `paleta_cambiada`, que aparece en el documento de ejemplo de ARQUITECTURA.md.
- MongoDB corre sin autenticación.

## No probado

- (Cuando se escribió esto no había SDK de Android; hoy el APK de depuración se compila, ver «Fase A, tanda del 21/12/2026».) Estaba sin probar en un teléfono: `CapacitorHttp` con `FormData`, permisos, lector nativo, cámara y GPS reales.
- Escaneo de un QR con cámara (el navegador de pruebas la bloquea).
- En pantalla: cierre de sesión por 401, reintentar o descartar en «Pendientes» (la lógica sí tiene pruebas).
- Arranque desde cero con volúmenes vacíos; el recorrido usó el stack con datos.
- Caída del primario del replica set, caída de Redis durante un registro y caída de tag-service en el stack real (sí con el simulado).
- Pruebas de auth-service: no se tocó.

## Fase 4b, Hito 3: inspección del técnico

Borrador guardado solo, «Listo para enviar», envío con una confirmación, hasta 4 fotos, margen del GPS y envío automático activable. Recorrido en el navegador con GPS simulado e imágenes generadas (inspección marcada SIMULADO en la base local).

**No probado:**

- Cámara y compresión de fotos en un teléfono real.
- «Corregir» una inspección rechazada, en el navegador (la cola sí tiene prueba; la confirmación al reemplazar un borrador no).
- Envío automático apagado, en el navegador (sí con pruebas).
- Envío de 4 fotos desde la app (en el navegador se enviaron 2; las 4 se prueban en `ms3`).

## Fase 4b, Hito 5: reporte ciudadano (inspection-service)

Rutas `/api/inspecciones/reportes`, solo CIUDADANO, con fotos sin metadatos y límites por usuario e IP. Probado con Testcontainers.

El gateway añade la IP del cliente (`xfwd`) y `TRUST_PROXY_HOPS` dice cuántos proxies creer. Recorrido real por el gateway: registro de un CIUDADANO de prueba y reporte con foto con GPS, guardada sin metadatos y contada por IP.

**Pendiente:** el límite de peticiones del propio gateway usará la IP de Caddy en producción.

**No probado:** el camino de producción con Caddy (los 2 saltos solo con pruebas).

## Fase 4b, Hito 6: app del ciudadano

Con rol `CIUDADANO` la app abre sus propias pestañas: **Reportar** (tipo de criadero, ubicación redondeada a unos 100 m, una foto opcional, borrador y cola sin señal), **Mis reportes** (por enviar, borrador y enviados, con borrado de uno o de todos), **Prevención** (consejos generales, sin diagnóstico) y **Ajustes**. El aviso de privacidad muestra a cada rol lo que le toca. De un reporte enviado no se guarda copia en el teléfono.

Capturas en `docs/capturas/fase4b/h6/`.

**No probado:** cámara y GPS reales (en el navegador se simularon) ni un teléfono; envío sin señal, reporte rechazado, «Corregir» y el límite diario (429) en el navegador (sí en pruebas unitarias).

## Fase 4b, Hito 6b: registro y privacidad del ciudadano

- Pantalla **Crear cuenta** (`/registro`): nombre, correo, contraseña de 8 a 72 caracteres y enlace al aviso de privacidad. Usa `POST /api/auth/register`, que siempre crea un `CIUDADANO`, y entra directo.
- La ubicación del reporte se redondea a unos 100 m en el teléfono al capturarla: ni el borrador ni la cola guardan la exacta (prueba `ubicacion.spec.ts`). El servidor redondea otra vez y no la escribe en sus logs (prueba en `reportes.e2e-spec.ts`).
- Límite probado en el navegador: 10 reportes entran y el 11 queda en el teléfono con «Llegaste al límite de reportes de hoy. Se enviará mañana.»

Capturas en `docs/capturas/fase4b/h6b/`.

**No probado:** un teléfono real; que el reporte retenido salga solo al día siguiente.

## Fase 4b, Hito 7: ajustes y cierre

- **Diagnóstico** en Ajustes: versión, plataforma, conexión, cola y último envío. Sin correos, tokens ni ubicaciones.
- Tras el límite diario de reportes la cola ya no reintenta en bucle: prueba una vez al abrir la app, luego cada hora, o cuando se toca «Sincronizar ahora». El día del límite cambia a medianoche de Ecuador (UTC-5).
- `loggingBehavior: 'none'` en Capacitor: las respuestas de los plugins, incluido el GPS, no van a logcat.
- Arranque de la compilación de producción: primera pintura en unos 0,2 s en el navegador de este equipo (370 KB con gzip). No es una medida en un teléfono.

Capturas en `docs/capturas/fase4b/h7/`.

**Pendiente:** PIN o biometría (no se implementó). **No probado entonces:** logcat y el arranque en un teléfono (el APK de depuración ya se compila: ver «Fase A, tanda del 21/12/2026»).

## Fase 4b, Hito 4: mapa, historial y números

- **Mapa del técnico** con Leaflet y teselas de OpenStreetMap: atribución visible, marcadores con forma y signo, sin precarga. Las teselas vistas quedan en Cache Storage (30 días, máximo 400). Sin conexión queda la lista por distancia.
- **Historial propio**, **«Mis números»** y **búsqueda por código de trampa**. En ms3: `GET /api/inspecciones?mias=true` y `GET /api/inspecciones/mias/resumen` (conteos del propio técnico), con índice `{ tecnico_id, timestamp }` y pruebas.
- Dependencia nueva: `leaflet` (BSD 2-Clause).

Capturas en `docs/capturas/fase4b/h4/`.

## Cierre de la Fase 4b (18/12/2026)

Pruebas en Docker: móvil 174 (Vitest) y 18 (node) con `ng build`; panel web 221 y 18 con `ng build`; ms3 114 de 114. `docker compose up -d --build` con todos los servicios sanos.

**La rama `fase-4b-movil` ya está unida a `main`** (commit `42b2a40`).

**No probado entonces:** teléfono real (cámara, GPS, logcat, mapa y caché de teselas en Android); el APK de depuración ya se compila (ver «Fase A, tanda del 21/12/2026»). **Pendiente:** PIN o biometría.

## Fase 4b, Hito 4b: pulido visual

- Mapa a media pantalla o más, lista en un panel plegable, grupos de marcadores que se abren al acercar.
- «Hoy»: margen al final de la lista; buscador con lupa y «Ej. OV-01»; flecha cuando hay más filtros.
- Con «Datos de demostración» activo, el historial y las enviadas llevan «SIMULADO» y el rótulo lo dice. Las 5 inspecciones antiguas sin marca se trataron después (ver abajo).
- El historial vuelve a poner nombre a las trampas reales con la demostración activa.
- Prueba en ms3: `?mias=true` usa solo el usuario del token; un parámetro de técnico se rechaza con 400 (en el resumen se ignora).

Capturas en `docs/capturas/fase4b/h4b/`.


## Fase 4b: quién ve qué (18/12/2026)

En `GET /api/inspecciones` y en las fotos manda el rol del token: TECNICO solo recibe lo suyo (un parámetro de técnico se ignora; una foto ajena da 404) y SUPERVISOR y ADMIN ven todo. Con pruebas en ms3.

## Fase 4b: datos antiguos marcados y cierre (18/12/2026)

Se añadió `SIMULADO` en `formulario.observaciones` de 5 inspecciones de la base local, todas del técnico 4 y sin observaciones. Fue una edición directa en MongoDB (no pasa por la API ni deja registro en `auditoria`); el resto de sus campos no cambió y no se borró nada.

| id | fecha (UTC) |
|---|---|
| `8456ffde-6b21-4c55-a733-f8351c6f7bb9` | 2026-12-13 03:30 |
| `787bb215-c2ed-42dc-a123-f205f3a9fe13` | 2026-12-13 14:15 |
| `4c62cdc9-51ff-4f84-acfa-cd7ed6ed05db` | 2026-12-13 15:39 |
| `e146b715-e641-4fe4-97ad-5ccfb78aeb40` | 2026-12-13 15:49 |
| `2b5cf3f2-c42f-4017-90f5-6c9e9d2b48ff` | 2026-12-13 15:49 |

Suites completas en Docker: móvil 178 (Vitest) y 18 (node) con `ng build`; panel web 221 y 18 con `ng build`; ms3 115; ms0 31. `docker compose` con todos los servicios sanos. La rama se unió después a `main`.


## Fase 5, Hito 1: datos reales (ms6-datos, 19/12/2026)

`servicios/ms6-datos` (`datos-service`, Go, puerto 8086, base `vectortrack_datos`) ingiere casos
semanales reales por provincia (OpenDengue, OBSALUD, gacetas del MSP), clima (Open-Meteo) e índice
ONI (NOAA), con fuente, licencia y checksum, y publica `datos.updated`. Fuentes y límites:
[fase5/FUENTES.md](fase5/FUENTES.md). Evidencias: [evidencias/fase5-datos.md](evidencias/fase5-datos.md).

Comprobado: pruebas de Go (con MongoDB y Redis en contenedores) y del extractor; ingesta real;
repetirla no cambia nada; modo sin conexión (`DATOS_MODO_OFFLINE=true`, desde la caché).

No probado: ingesta con la red del equipo cortada; `POST /api/datos/ingestas` contra el stack real
(sí en las pruebas). Pendiente: capturas de Compass e ingesta programada (opcional).

## Fase 5, Hito 2: pronóstico (ms7-ml, 19/12/2026)

`servicios/ms7-ml` (`ml-service`, puerto 8087) entrena con las series de `datos-service` y sirve
pronóstico, riesgo y ficha. Resultados y límites: [FICHA_MODELO.md](../servicios/ms7-ml/FICHA_MODELO.md).
En el Hito 1 se cambió además la población a la del INEC (revisión 2024, año 2026) y se excluyó
2021 del entrenamiento.

Comprobado: pytest (sin fuga de futuro, partición temporal, líneas base, suficiencia, contrato
con ms6, activación, roles); entrenamiento con datos reales; `datos.updated` real dispara el
reentrenamiento; 401 y 403 en el stack.

No probado: `POST /api/ml/entrenar` en el stack real (sí el control de rol).

## Fase 5, Hito 4: gateway, panel y tarjeta ciudadana (19/12/2026)

Rutas `/api/datos` y `/api/ml` con roles en el gateway; página «Pronóstico» del panel (línea de
tiempo, riesgo y tendencia, error por horizonte, «Situación actual»); tarjeta en Prevención de la
app. Nivel de riesgo nuevo, descrito en la [ficha](../servicios/ms7-ml/FICHA_MODELO.md). Vista
pública y mapa de zonas quedan como [propuestas](fase5/PROPUESTAS.md).

Comprobado: pruebas de gateway, ml, panel y app, y sus compilaciones; 403 del ciudadano por el
gateway real; las pantallas con respuestas reales guardadas, en un servidor de prueba local con
acceso ficticio. Capturas en `docs/capturas/fase5/`.

No probado: el panel y la app entrando con una cuenta real contra el stack; la tarjeta en Android
(necesita `adb reverse tcp:8086`); un mapa de provincias (no está hecho).

## Ajustes del ciudadano (18/12/2026)

«Enviar reporte» espera al tipo de criadero y a la ubicación y dice qué falta; «Mis reportes» vacío ofrece «Hacer mi primer reporte»; los fallos de ubicación al reportar se muestran en tono neutro. Capturas en `docs/capturas/ajustes-ciudadano/`.

## Fase 5, Hito 3: indicadores de ovitrampas (ms5-epi, 19/12/2026)

`epi-service` consume `inspection.created` y `zona.updated`, guarda `conteos_huevos` (time-series) y
sirve `GET /api/epi/indicadores` (IPO, IDH y huevos por zona y semana) con caché en Redis. Cada fila
lleva su `origen`. Detalle en su [README](../servicios/ms5-epi/README.md) y
[evidencias](evidencias/fase5-epi.md).

Comprobado: 12 pruebas JUnit con MongoDB 8 y Redis 7, pruebas del gateway, y en el stack real dos
inspecciones de demostración (suman lo mismo que `inspection_db`), caché e invalidación.

Limitaciones: ms3 no corrige ni anula inspecciones, así que se conserva la primera lectura (si algún
día lo permite, hará falta un evento de reemplazo por `inspeccion_id`); una sola instancia; solo se
reconstruye lo que siga en los streams. No hay pantalla en el panel. Faltan las capturas de Compass.

## Interruptor de la etiqueta «SIMULADO» (19/12/2026)

`MOSTRAR_ETIQUETA_SIMULADO` (por defecto `true`) la oculta en panel y app sin reconstruir imágenes; el
gateway la publica en `GET /api/config`. Queda siempre el pie «Demo académica». Detalle en
[DISENO.md](DISENO.md#etiqueta-simulado).

Comprobado: pruebas de gateway, panel, app y ms5 (sin cambios), y el stack local con `true` y
`false`. Capturas en `docs/evidencias/interruptor-simulado/` (sin subir a git).

No probado en Android al hacerlo (el APK de depuración se compiló después: ver «Fase A, tanda del 21/12/2026»).

## Redis con estructuras reales (19/12/2026)

Ranking de zonas por IPO (sorted set, epi-service), cobertura semanal de ovitrampas (sets, inspection-service) y ciudadanos distintos que reportan (HyperLogLog, inspection-service). Se ven en el Resumen del panel, con selector de las 5 últimas semanas, y la cobertura también en «Hoy» de la app. Claves, TTL y reconstrucción en [ARQUITECTURA.md](ARQUITECTURA.md#6-redis-a-fondo); comandos para capturas en [evidencias/redis-estructuras.md](evidencias/redis-estructuras.md).

- **Falta en `.env`:** `PARTICIPACION_HMAC_SECRET`. Sin ella, la participación sale de MongoDB y no hay HyperLogLog.
- **Limitaciones:** una sola instancia de ms3 y ms5; la cobertura de semanas pasadas usa las ovitrampas activas de hoy.
- **Privacidad, pendiente:** la IP y el id de usuario de las claves de límite quedan en AOF y RDB después del TTL (propuesta en ARQUITECTURA.md, sección 6).

## Datos de demostración (20/12/2026)

Generador reproducible y borrable de datos **simulados** de El Oro, con la semana actual y coherente con el pronóstico real: `scripts/datos-demo.ps1` (`sembrar`, `resembrar`, `estado`, `borrar`). Detalle, supuestos y limitaciones en [DATOS-DEMO.md](DATOS-DEMO.md).

- El panel abre en «El Oro (provincia)» y filtra por cantón; la participación sigue siendo provincial.
- Las fotos de inspección se guardan ahora sin EXIF. Las anteriores no se reescriben.
- La app no cambia de código.

## Estado de la Fase 5 (20/12/2026)

**Hecho:** datos reales (`datos-service`), pronóstico (`ml-service`), indicadores (`epi-service`), rutas en el gateway, «Pronóstico» en el panel y tarjeta en la app, ranking, cobertura y participación en Redis, datos de demostración de 12 semanas y el cierre por inactividad del panel (tarea A1, IamCris0).

**Suites del 20/12/2026, todas en verde:** auth 5, gateway 63, ms2 19, ms3 167, ms4 51, ms5 22, `datos-service` (`go vet` y `go test`), `ml-service` 12, panel 290 (Angular) y 19 (node) con `ng build`, app 210 (Vitest) y 20 (node) con `ng build`.

**Pendiente:**

- Capturas propias para la entrega (Compass y Redis).
- Ingesta programada de los datos reales (hoy se lanza a mano).
- Pruebas con un teléfono real: el APK de depuración ya se compila e instala por USB (Samsung SM-A566E); falta recorrer con él la lista de [PRUEBA-MOVIL.md](PRUEBA-MOVIL.md).
- **Antes de la defensa:** cargar la gaceta más reciente. El pronóstico llega hoy a la semana 3 de 2027.
- Las dos mejoras del cierre por inactividad del [BACKLOG](BACKLOG.md).

## App móvil, Fase A, H5a: revisión de reportes (ms3 y ms0)

- `reportes_ciudadanos` gana campos **opcionales** (`revision`, `canton`, `publicar_foto`); los reportes anteriores siguen siendo válidos sin migrar y cuentan como RECIBIDO. Hay respaldo previo en `docker-data/respaldos/` (fuera de git).
- Rutas nuevas `/api/inspecciones/revision` (bandeja, resumen, foto, cambio de estado con estado esperado y 409) solo para SUPERVISOR y ADMIN; el gateway las enruta con un prefijo aparte, sin tocar la regla de `/reportes`.
- Motivos solo de lista, validados en servidor. Textos de privacidad de la foto en [PRIVACIDAD.md](PRIVACIDAD.md).
- Para que rija en el stack: `docker compose up -d --build inspection-service api-gateway` (el validador se aplica al arrancar inspection-service).

## App móvil, Fase A, H5b, H6 y H7: supervisión, configuración y pulido (21/12/2026)

- **Supervisión (H5b):** pestañas Revisión, Métricas y Más (ADMIN usa las mismas); `/` lleva a cada rol a su inicio. Bandeja con filtros por estado, cantón y tipo, foto por blob con token, ubicación aproximada en texto, cambio de estado con motivo de lista cerrada y **409 sin pisar** (muestra lo que dejó la otra persona). Métricas con sparkline propio y el índice de ovitrampas de la provincia (positivas entre leídas; «Simulado» si no es de campo).
- **Configuración (H6):** preferencias de uso, «Descargar mis datos», espacio usado, ayuda, fuentes y versión; avisos locales (recordatorio semanal y ovitrampas sin lectura; los de estado de reportes y semáforo quedan «Próximamente (requiere avisos push)»).
- **Cuenta (D7, ms1):** `PUT /api/auth/me` (nombre), `PUT /api/auth/me/password` (pide la actual), `POST /api/auth/me/verificar` y `DELETE /api/auth/me` (solo CIUDADANO, con contraseña; idempotente). Contraseña incorrecta: 403; tras 5 fallos en 15 min por usuario: 429 (contador en memoria). Sin cambios de tablas ni de gateway; ninguna contraseña ni token en logs (hay prueba). La app borra los reportes y después la cuenta. Página pública `/eliminar-cuenta` en el panel web. ms1: 15 pruebas (10 nuevas).
- **Pulido (H7):** el botón atrás del teléfono retrocede un paso en el reporte; Historial rediseñado con `ui-*`; calidad de foto sin arrastrar la cámara al bundle inicial.

## App móvil, Fase A, H3 y H4: ciudadano y técnico (21/12/2026)

- **Backend nuevo (solo lectura, cada ruta exacta en el gateway):** `GET /api/ml/semaforo` (D3), `GET /api/epi/canton/semana` (D4) y `GET /api/trampas/ultimas-lecturas` (D5). Reglas, mínimos y relación con el nivel del panel en los README de ms7, ms5 y ms3.
- **Ciudadano:** Inicio con el semáforo (depósito de agua), «¿Por qué este color?», rango rotulado «estimación», «Tu cantón» (lista, sin GPS, SIMULADO) y la tarjeta de El Niño solo si la configuración lo declara; reporte en tres pasos con cantón y «No publicar mi foto»; «Mis reportes» con la línea de estados, el motivo y Corregir (PUT); «Mi patio» con lista semanal, recordatorio inexacto (solo Android, sin alarma exacta: el permiso se quita del manifiesto) y tarjeta para compartir sin ubicación.
- **Técnico:** «Hoy» con resumen, ovitrampas sin lectura hace más de 7 días, ruta por sector y estado de la cola; teclado numérico grande en la ficha de inspección; Cola con los componentes nuevos. NFC (opcional, experimental) y D6 (sin acceso, dañada, retirada) pasan a la Fase B.
- Para que rija: `docker compose up -d --build inspection-service api-gateway epi-service ml-service`. ml-service se reentrena solo al arrancar (unos 3 minutos); hasta entonces `/api/ml/semaforo` da 503 y la app muestra «sin datos». Probado contra el stack real el 21/12/2026.

## App móvil, Fase A: tanda del 21/12/2026 (APK en un teléfono real)

Commits `2f4b864` (ms3), `8197850` (app) y `e6c0d13` (docs). El APK de depuración se compila (Android Studio, Gradle) y se instala por USB en un Samsung SM-A566E; el teléfono llega al gateway con `adb reverse tcp:8080 tcp:8080`, que se pierde al reconectar el cable y hay que repetir.

- **`ubicacion_aproximada` de punta a punta.** Si el GPS no responde en unos 12 s, el reporte ofrece la última ubicación conocida o el centro del cantón y queda marcado «Ubicación aproximada» en el teléfono. ms3 acepta el campo **opcional** `ubicacion_aproximada` (solo se guarda cuando es `true`; los reportes anteriores siguen siendo válidos), y supervisión lo ve como chip en la bandeja y en el detalle. Corregir con un GPS nuevo quita la marca.
- **Aviso de conexión único y descartable.** Sin conexión sale un solo aviso compacto («Sin conexión · 1 reporte guardado»); se cierra con la X o deslizándolo y vuelve si hay otro pendiente o un error de envío. «Lo último guardado» solo aparece en pantallas con datos. «Mis reportes» sin conexión no repite el error de carga.
- **Vertical bloqueado.** La actividad va con `android:screenOrientation="portrait"`; el diseño horizontal queda para la Fase B. Zona segura y franja de estado únicas.
- **Permiso de notificaciones sin alarma exacta.** Los recordatorios locales se programan con `isExactNotification: false` y `SCHEDULE_EXACT_ALARM` se quita del manifiesto, así que el sistema pide solo el permiso de notificaciones y no lleva a «Alarmas y recordatorios». Si se deniega, la app lo explica y ofrece «Abrir ajustes».
- **Descargar mis datos, completo.** El JSON de ciudadanía incluye `recordatorio_semanal`, `mi_patio` y `publicar_foto` en cada reporte, y nada de token ni contraseña.
- **«Cómo llegar».** Botón en el detalle del reporte (supervisión) y en la ficha de la ovitrampa (técnico), con las coordenadas como texto secundario. Abre `https://www.google.com/maps/dir/?api=1&destination=LAT,LNG`; en el teléfono hay además «Abrir en otra app de mapas» (`geo:`). Con ubicación aproximada avisa antes («confírmala antes de ir»); sin conexión avisa y deja abrir igual. Sin claves, sin servicios de pago y sin cambios en el servidor. 31 pruebas nuevas (`core/como-llegar.spec.ts`, `componentes/como-llegar.spec.ts`); suite completa y `ng build` en verde. Verificado en el navegador (390×844, tema oscuro, letra «Muy grande»). **Sin probar en el teléfono:** que Google Maps abra en modo ruta, el selector de `geo:` y el aviso sin conexión en el dispositivo (el APK con este cambio se compiló, pero no había teléfono conectado para instalarlo).
- **Sin probar en el teléfono:** el recorrido completo de [PRUEBA-MOVIL.md](PRUEBA-MOVIL.md) (cámara nativa, Keystore del token, notificaciones, vibración, menú de compartir, «Solo Wi-Fi», botón atrás y barra de estado); la prueba sin conexión con `adb reverse --remove-all`.

## Despliegue en una VM (rama `feature/despliegue`, 21/12/2026)

- Hecho y probado **solo en local**: compose de producción con Caddy y MongoDB con autenticación, IP real en el gateway, scripts de despliegue, administrador, demostración, respaldo y restauración, y la guía [DESPLIEGUE.md](DESPLIEGUE.md).
- (Sustituido el 25/12/2026, ver el final.) Aviso de privacidad **provisional** en `/privacidad` del panel (sin sesión) y en la app: solo el texto de la foto del reporte del borrador. No cubre la cuenta, la IP, el alojamiento ni los respaldos.
- App: `npm run build` apunta a `https://aedex.app`; `npm run build:usb` conserva el cable y necesita `gradlew assembleDebug -PaedexUsb` para admitir HTTP.
- **Sin probar:** Azure, Name.com, certificado real, subida a Blob y el APK de producción en el teléfono.
- **Recorrido completo (21/12/2026), siguiendo la guía en una VM simulada** (contenedor Ubuntu 24.04, 2 procesadores, 8 GiB, desde volúmenes vacíos): ciudadanía, supervisión, técnico con QR, alertas en vivo, panel, cola sin conexión, descarga y eliminación de cuenta; límites por IP sin poder falsearla con `X-Forwarded-For`; desde fuera solo 80 y 443; actualización, parches, vuelta atrás, respaldo, restauración (sobre los datos y sobre una instalación vacía) y reinicio. Pico de la aplicación: unos 2,5 GiB sin contar caché.
- gitleaks sobre todo el historial: 11 hallazgos, todos claves de prueba o el marcador de `.env.example`. ZAP baseline: sin fallos. Trivy: subidas de versión en auth, epi, inspecciones, pronóstico y panel; lo que queda está en [BACKLOG.md](BACKLOG.md).
- Nuevo `scripts/generar-qr.sh`: en producción no había forma de generar un QR.
- **Pendiente:** unir a `main`.

## Fase B (anotada, sin implementar)

- **Asignación de reportes a técnicos con confirmación de visita en campo.** Hoy «Atendido / Visitado por el equipo» es solo una etiqueta que escribe supervisión. Flujo propuesto: supervisión asigna, el técnico lo ve en «Hoy» con «Cómo llegar», marca «Visitado» en el sitio (ubicación y hora, aviso sin bloquear si está lejos) y esa confirmación pasa el reporte a Atendido. Diseño, estados, rutas, privacidad, riesgos y estimación en [fase-b/ASIGNACION.md](fase-b/ASIGNACION.md); la decisión entre la versión completa y la reducida (~3 días) está pendiente.
- NFC (opcional, experimental) y D6 (ovitrampa sin acceso, dañada o retirada).
- Diseño horizontal adaptable (hoy la app va fija en vertical).
- Mapa sin conexión y elegir el punto del reporte en un mapa.
- Avisos push: «Estado de mis reportes» y «Cambio de semáforo» (hoy «Próximamente»).
- PIN o biometría; sesiones activas.
- Reconocimiento de criaderos en el dispositivo (experimental, sin evidencia validada en fotos de celular), retos y meta del barrio, métricas avanzadas, inglés y kichwa.

## Instalación de ovitrampas por QR (rama `feature/instalacion-qr`, 22/12/2026)

Una ovitrampa ya no nace con coordenadas escritas a mano: supervisión imprime etiquetas sin ubicación y el primer escaneo la instala con el GPS del técnico. Diseño en [ARQUITECTURA.md](ARQUITECTURA.md#instalación-de-ovitrampas-por-qr).

- **Hecho:** estados, lotes, instalación, reubicación e historial (tag-service); 14 zonas cantonales de respaldo (OpenStreetMap, no oficiales); PDF de etiquetas; `instalada_en` (inspection-service); página Ovitrampas en el panel; instalar, reubicar y cola sin señal en la app.
- **Pruebas:** tag-service 113 (PDF decodificado y firmas comprobadas), gateway 132, panel 318 más 19 de diseño y proxy, app 501 más 44 de reglas; recorrido por el gateway con sesiones reales.
- **Probado en un teléfono (APK de cable, backend local):** instalar con red, instalar sin red y sincronizar, inspección por QR, mapa, «Cómo llegar» y reubicar con historial.
- **En producción (22/12/2026, `main` `ce2507d`):** servidor actualizado con `desplegar.sh`, 14 zonas cantonales cargadas y lote `OV-0001`…`OV-0003` generado desde el panel. Con la APK de producción en un teléfono: instalación por QR (11,8 m de precisión), inspección rechazada a 46 m y aceptadas entre 7 y 15 m.
- **Sin probar:** la hoja impresa en papel y la vuelta atrás.
- Fallos vistos y no corregidos: en [BACKLOG.md](BACKLOG.md).

## Sesión del panel y gestión de usuarios (rama `feature/sesion-usuarios`, 22/12/2026)

Recargar el panel ya no pide entrar, y administración puede listar, desactivar y cambiar de rol a las personas. Sin migraciones ni variables nuevas.

- **Sesión del panel:** token y hora de la última actividad en `sessionStorage`; recargar no alarga los 15 minutos, mover el ratón cuenta y cerrar sesión cierra también las pestañas duplicadas. Riesgo frente a XSS y límites de la CSP en el [README del panel](../web/README.md).
- **auth-service:** lista con búsqueda, activar, desactivar y cambiar rol. Nadie se toca a sí mismo y siempre queda un ADMIN activo, también con dos cambios simultáneos.
- **Corte del token:** `auth:corte:{id}` en Redis y 401 en el gateway. Evidencia en [corte-redis.md](evidencias/sesion-usuarios/corte-redis.md).
- **Panel:** página Usuarios y nombres en el historial de cada ovitrampa, sin correos para supervisión.
- **App:** la cola de quien es desactivado o cambia de rol se conserva y sale al reactivarlo. Tabla de casos en el [README de la app](../movil/README.md#cuenta-desactivada-o-con-otro-rol).
- **Pruebas:** auth-service 49, gateway 149, panel 363 más 19 de diseño y proxy, app 516 más 44 de reglas. Recorrido en el navegador contra el stack local y ensayo del corte con el compose de producción.
- **Probado en un teléfono (Samsung SM-A566E, APK de cable, backend local, 22/12/2026):** un técnico instaló OV-0028 y guardó una inspección sin conexión; administración lo desactivó desde el panel. Al volver la conexión, el servidor respondió 401 y la inspección siguió en la cola. Al reactivarlo y entrar de nuevo se envió sola: un 201 y una sola inspección en el servidor.
- **Sin probar:** en el teléfono, el aviso «Tu cuenta está desactivada» con el recuento (sí en el navegador) y el cambio de rol; las APK ya instaladas; un equipo suspendido de verdad y el despliegue en la VM.
- **Unido a `main`** el 22/12/2026 (PR 6). **Pendiente:** desplegar ([pasos](DESPLIEGUE.md#actualizar-a-la-gestión-de-usuarios)) y generar la APK. El refresh token queda descrito como etapa posterior en [BACKLOG.md](BACKLOG.md#etapa-posterior-refresh-token).

## Rediseño v2 (rama `feature/rediseno-v2`)

Estado al 23/12/2026: integrado en `main` y sin desplegar. Antes de tocar una pantalla, leer [DISENO.md](DISENO.md): reglas, componentes y lo que ya se aprobó o rechazó. No cambian API, servicios, sesión, roles, sincronización, cálculos ni claves de almacenamiento.

### Hecho y aprobado

| Commit | Contenido |
|---|---|
| `b2667fe` | Identidad, relieve 3D, Entrada, Resumen, Mapa, Hoy del técnico e Inicio del ciudadano |
| `a4753bd` | App más tranquila (Bienvenida, Entrada, Hoy, Inicio, Revisión y detalle, Mapa del técnico), paneles plegables, «Gráficos 3D» y fluidez en Edge |
| `79c710c` | Pronóstico, Alertas, desplegables corregidos y `MOSTRAR_ETIQUETA_SIMULADO` en producción |
| El que añade esta sección | Ovitrampas, Inspecciones, Usuarios y Ajustes; DISENO.md y PROGRESO.md al día |

Pruebas en esa fecha: panel 472 más 23 de diseño, proxy y relieve; app 542 más 45 de reglas. Las dos compilan (avisos de tamaño conocidos en `mapa.scss` e `inspeccion.page.scss`).

### Hecho después

| Commit | Contenido |
|---|---|
| `985aacb` | Etapa A: un solo sistema de avisos y Escanear, Inspección, Instalación y reubicación, Cola e Historial |
| `787ddd1` | Etapa B: Reportar, Mis reportes, Prevención, Mi patio, Métricas, Más, Registro, Avisos, Privacidad y Sin acceso en la app; Privacidad, Eliminar cuenta, Sin acceso y los errores en el panel; documentos al día |
| `983317d` | Últimos detalles y revisión final: movimiento de la entrada, dibujos vacíos, nombres legibles, «Cómo llegar» discreto, un solo error en Resumen, la misma escala de letra en las dos aplicaciones y el panel sin cortes con la letra del navegador al 150 % |
| `35522cd` | Decisiones de la revisión: cifrado contado como es en cada plataforma, nombres legibles en Inspecciones del panel, rechazos por distancia sin «Reintentar», campos propios en «Cambiar contraseña», un solo bloque de ubicación bloqueada, «Ovitrampas con huevos» en lugar de IPO y por qué los focos y las lecturas con huevos no siempre coinciden |
| `6d07d2d` | Fallos vistos en el teléfono: volver, avisos, ayuda, login con la sesión abierta y curvas de la entrada (lista más abajo) |

Con esto todas las pantallas del panel y de la app tienen el diseño nuevo. Pruebas al integrar: panel 476 más 23; app 623 más 47.

### Falta

- ~~Texto definitivo de Privacidad y Eliminar cuenta~~ y ~~contacto de ayuda~~: hechos en `feature/privacidad-google` (al final de este archivo).
- En el Resumen, los focos salen de la geobase simulada y «leídas con huevos» suma también las inspecciones guardadas. No se pueden igualar sin ocultar lecturas; cuando difieren, la pantalla dice dónde y en cuántas.
- El código corto (`OV-0014`) para entrar sin cámara en Escanear no está hecho, por decisión.

Después:

- Lo que falta de la prueba en el Samsung (lista más abajo).
- **El pronóstico llega hasta el 23 de enero de 2027** (ver abajo); después hay que cargar datos, y la pantalla lo dice.
- `docs/evidencias/instalacion-qr/H5/cola.png` está sin guardar a propósito: no agregarla ni borrarla.

Forma de trabajo acordada: por hitos, con capturas en claro y oscuro y una parada para aprobar. Cada commit es local, con permiso expreso y revisión de secretos. Al final de cada etapa, una crítica externa y una sola ronda de correcciones.

### Levantar los servidores

Desde la raíz, con Docker Desktop abierto. Si los contenedores ya están activos, basta con los dos últimos, cada uno en su terminal.

```powershell
docker compose up -d
```

```powershell
npm --prefix web start
```

```powershell
cd movil; npx ionic serve
```

- Panel: <http://127.0.0.1:4200>. App: <http://localhost:8100>. Si es la primera vez, `npm install` en `web` y en `movil`.
- La cuenta de administración usa `ADMIN_PASSWORD` de `.env`. Las demás cuentas locales están fuera del repositorio.
- En Usuarios y Ovitrampas los cambios son reales en la base local: al probar, abrir la confirmación y cancelar.
- El inicio de sesión admite 10 intentos por minuto y dirección.

Pruebas del panel (desde `web`) y de la app (desde `movil`), en los dos casos:

```powershell
npm test
```

### Probar en el Samsung

Probado en un Galaxy A56 el 23/12/2026, por cable. Compilar para cable e instalar siempre **encima** (`adb install -r`), sin desinstalar ni borrar datos, porque se perdería la cola: pasos en el [README de la app](../movil/README.md#compilar-el-apk-con-android-studio).

**Comprobado a mano por el equipo:** arranque, lectura de un QR real, instalación con GPS, inspección con foto sin conexión, Cola y un solo envío al reconectar (OV-0003, confirmado en el panel). Con los arreglos de abajo ya instalados, también el gesto «volver», quitar avisos deslizando y el reporte como ciudadanía.

**Fallos encontrados en esa prueba y corregidos:**

| Fallo | Causa | Arreglo |
|---|---|---|
| «Volver» no hacía nada en Mapa ni en Historial | Ionic solo mira si hay algo debajo en la misma pila; esas pantallas se abren desde «Más» en una pila propia y el destino solo lo sabía la flecha | `core/volver.ts`: el gesto pulsa la flecha de la pantalla. Sin flecha, una pestaña vuelve al inicio del rol y el inicio sale de la app |
| «Cómo usar AEDEX» acababa en el login | Terminaba siempre en `/login`, también con la sesión abierta | Con sesión termina en «Entendido» y vuelve a «Más» |
| Se podía llegar al login con la sesión abierta | `/login` y `/registro` no miraban la sesión | `sinSesionGuard` lleva a cada rol a su inicio |
| Los avisos no se movían al deslizar | Se descartaba el gesto si los primeros 8 px no eran casi rectos, y `touch-action: pan-y` dejaba que el navegador lo cancelara | Se espera a que el gesto sea más horizontal que vertical, con `touch-action: none` (los avisos están fuera de las listas) |
| Salir del lector de QR con «volver» enseñaba «Failed to scan code.» | El lector de Google responde distinto a su X que al gesto | Las dos salidas cuentan como cancelar |
| Lo último tocado podía faltar en el borrador al volver enseguida | El autoguardado iba un instante después | Inspección y Reportar guardan al salir |

**Comprobado por cable, con gestos enviados por adb (técnico):** volver desde Mapa, Historial, Avisos, privacidad, ayuda, Escanear, Inspección, Cola y «Más»; con una hoja, un diálogo, la cámara y el lector abiertos se cierra primero eso; el borrador se conserva; avisos deslizados rectos, inclinados, en arco y con temblor. Los otros tres roles se comprobaron en el navegador.

Falta por probar:

- [ ] Icono y arranque sin parpadeo, en claro y oscuro.
- [ ] Entrada: el logotipo y las curvas se dibujan una vez, con fluidez, y se puede escribir mientras tanto; al entrar, la ola hace una onda y pasa a la app.
- [ ] Lectura al sol en Hoy, Escanear e Inspección; tema claro y alto contraste.
- [ ] Uso con una mano, botones cómodos y nada tapado por la barra de estado o la de gestos.
- [ ] Tanque del ciudadano: sube una vez, hace una onda al tocarlo y se queda quieto; fluidez y batería.
- [ ] Tamaños de letra Grande y Muy grande sin cortes.
- [ ] Hoy: la más cercana con el GPS real, «Cómo llegar» y mapa sin señal con lo ya visto.
- [ ] Escanear, guardar y enviar: animación corta y vibración, sin retrasar nada.
- [ ] Ovitrampa nueva: no enseña código interno antes de enviar y después muestra su `OV-000x`.
- [ ] «Reducir animaciones» en la app y en Android.
- [ ] Reubicación con GPS real y aviso de lejanía.
- [ ] Gesto «volver» desde Instalación y reubicación.
- [ ] Teclado del teléfono abierto en observaciones y en la dirección escrita: nada queda tapado.
- [ ] TalkBack lee los avisos al salir.
- [ ] Ciudadanía: editar y anular un reporte desde «Mis reportes» y corregir uno devuelto por supervisión.
- [ ] Ubicación bloqueada desde los ajustes de Android: Inspección y Reportar lo dicen, «Abrir ajustes del teléfono» lleva a la ficha de la app y «Reintentar» la vuelve a tomar.
- [ ] «Cambiar contraseña»: la hoja no queda tapada por el teclado.
- [ ] Más: «Avanzado» se abre y se cierra, los permisos salen bien y «Abrir ajustes del teléfono» funciona.
- [ ] Recordatorio semanal y aviso de ovitrampas sin lectura: solo existen en Android.
- [ ] Mi patio: «Compartir mi revisión» abre el menú de compartir.
- [ ] Métricas: el punto final del gráfico se ve redondo.
- [ ] El resto de la lista general de [PRUEBA-MOVIL.md](PRUEBA-MOVIL.md).

## Pronóstico hasta enero de 2027 (23/12/2026, rama `feature/pronostico-2027`)

- Datos: gaceta SE 49 (confirmado hasta la SE 45).
- [Estudio](fase5/ESTUDIO-PRONOSTICO.md): ningún candidato mejora de forma consistente; se queda el procedimiento de siempre, que eligió ONI 8.
- El pronóstico llega a la SE 3/2027; las SE 1 a 3 van marcadas «menos seguras». El criterio se relajó después de ver los resultados ([ficha](../servicios/ms7-ml/FICHA_MODELO.md)). Febrero no es fiable.
- La activación nunca deja a El Oro sin datos y se puede volver atrás (`python -m app.activar`).
- En el teléfono, la marca «menos segura» aparece al instalar un APK nuevo. Falta desplegar en la VM.

## Parroquias y datos de los 14 cantones (23/12/2026, rama `feature/parroquias-datos-demo`)

- **Parroquias:** 64 oficiales (CONALI) en MongoDB con índice `2dsphere`; 26 urbanas de la Prefectura de El Oro aparte (LOTAIP 2023), que se quitan con `PARROQUIAS_URBANAS=no`. Filtro y contornos en el panel (Resumen, Mapa, Ovitrampas, Inspecciones, Alertas) y en la app del técnico (Hoy, Mapa, Revisión). Evidencia: [parroquias.md](evidencias/parroquias.md).
- **Datos simulados:** 185 ovitrampas en los 14 cantones, con altura, lluvia real, intervenciones e imperfecciones; fecha final con `-FechaFin`, `simular`, `verificar` y confirmación antes de borrar. Detalle en [DATOS-DEMO.md](DATOS-DEMO.md).
- **Se conservan** los datos reales, lo hecho a mano, las 83 ovitrampas anteriores y sus QR. Una prueba de `ms7-ml` falla si el modelo pide algo que no sea la API de datos reales.
- **Corregido:** en la app, los centros de Atahualpa, Chilla y Las Lajas caían fuera de su cantón. Las 14 zonas de respaldo del QR y los contornos del panel usan ya el límite oficial.
- **Ensayado** en una copia de la base restaurada desde el respaldo.
- **Corregido en el panel:** «hace N días» redondeaba las horas (7 días y medio salían como 8); ahora cuenta días de calendario de Ecuador.
- **Mapa en tres pasos:** provincia, cantón dividido en parroquias en 3D y calles; tonos solo para separar vecinos, sin recuadros de barrio ni manchas de agua, y «sin focos» que ya cuenta las lecturas hechas a mano. Recorridos los 14 cantones en claro, oscuro y teléfono. Detalle en [MAPA.md](MAPA.md).
- **Mapa más limpio (24/12/2026):** en las calles, cada parroquia con su color, límite continuo y nombre dentro; cifras solo al pasar el cursor o elegir; dentro de un cantón, una leyenda corta y las semanas plegadas; fuentes en una línea; sin encimes entre 900 y 1440 px.
- **Datos nuevos sembrados** en la base local; `verificar`, 10 de 10.
- **Pendiente:** desplegar (procedimiento en [DESPLIEGUE.md](DESPLIEGUE.md)); APK nuevo para ver el filtro en el teléfono.
- **Prueba inestable, ya en `main`:** «reubicar mueve la geocerca…» (`ms3 test/instalacion.e2e-spec.ts`) falla a veces.

## El ciudadano gestiona sus reportes (24/12/2026, rama `feature/ciudadano-gestiona-reportes`)

- Detalle, edición y **anulación** de los reportes propios mientras nadie los haya atendido o descartado; el servidor exige dueño y estado.
- Anular no borra: queda «Anulado», sin foto y fuera de todos los conteos. Se ve en la Revisión de la app y en la pantalla nueva «Reportes» del panel.
- `version` en el reporte: supervisión ya no puede cerrar uno que cambió mientras lo miraba.
- Sin conexión: los enviados no se editan; los que están en cola, sí.
- `verificar` de los datos demo tiene un control más (11).
- **Al desplegar:** respaldar `reportes_ciudadanos` antes (el validador anterior no admite `ANULADO`) y repartir el APK nuevo a supervisión a la vez que el servidor (el instalado falla al abrir un anulado).
- **Sin probar en un teléfono:** pasos en [PRUEBA-MOVIL.md](PRUEBA-MOVIL.md).

## Privacidad definitiva e inicio con Google (25/12/2026, rama `feature/privacidad-google`)

- **Google** en la app y en el panel, además del correo y la contraseña. Decisiones: un correo que ya tiene cuenta se une confirmando su contraseña una vez; el personal entra con Google solo después de unir así su cuenta; con Google solo se crean cuentas de ciudadanía, y desde la app. Contrato en el [README de auth-service](../servicios/ms1-auth/README.md).
- **Esquema:** `V2__google.sql` en `auth_db`. MongoDB no cambia.
- **Privacidad:** aviso definitivo, el mismo en los dos, con plazos y contacto. Base en [PRIVACIDAD.md](PRIVACIDAD.md).
- **No está hecho:** crear una contraseña en una cuenta de Google, separar Google de una cuenta, comprobar el correo de un registro normal y quitar la IP de los archivos de Redis.
- **Falta probar con una cuenta de Google real** (navegador y teléfono): necesita los clientes OAuth. Lista en [PRUEBA-MOVIL.md](PRUEBA-MOVIL.md#entrar-con-google).

## Vista pública de la web (25/12/2026, rama `feature/vista-publica`)

- Sin sesión, `/` muestra el dengue en El Oro: mapa por cantón (vista inicial) o parroquia con ovitrampas **simuladas**, casos semanales **reales** de la provincia, consejos y enlace a Privacidad. Con sesión nada cambia.
- **Rutas nuevas**, solo GET y sin token: `/api/publico/mapa` y `/api/publico/contornos` (ms3) y `/api/publico/tendencia` (ms6). Límite propio de 120 por minuto e IP (`RATE_LIMIT_PUBLICO_POR_MIN`) y caché en Redis `cache:publico:*`.
- **Privacidad:** solo niveles, nunca cifras; una parroquia se muestra desde 5 ovitrampas leídas y el cantón suma todas.
- Sin cambios en esquemas, validadores, índices ni en la app.
- **Descarga de la app Android:** añadida después ([DESPLIEGUE.md](DESPLIEGUE.md#publicar-la-apk)).

## Verificación en dos pasos (25/12/2026, rama `feature/2fa`)

- TOTP para `SUPERVISOR` y `ADMIN`, con contraseña y con Google, en panel y app. Voluntaria; `SEGUNDO_FACTOR_OBLIGATORIO` la exige por rol y se activa al entrar. Técnicos, ciudadanía y cuentas de demostración no cambian.
- **Esquema:** `V3__segundo_factor.sql` en `auth_db`, tres tablas nuevas; `usuario` no cambia. MongoDB no cambia.
- **Gateway:** tres rutas sin token (llevan un ticket), con el límite de ingreso.
- **Al desplegar:** generar `SEGUNDO_FACTOR_CLAVE`, repartir el APK nuevo y tener un segundo ADMIN ([DESPLIEGUE.md](DESPLIEGUE.md#actualizar-a-la-verificación-en-dos-pasos)).
- **Pruebas a mano:** se harán en producción, incluidas las de la verificación en dos pasos (decidido el 25/12/2026).
- **Sin probar:** teléfono físico, Google real y escaneo con Google y Microsoft Authenticator ([PRUEBA-MOVIL.md](PRUEBA-MOVIL.md#verificación-en-dos-pasos)).
- **Límites:** no hay «recordar este dispositivo»; activarla no cierra sesiones abiertas; quien sepa la contraseña puede provocar esperas de 15 minutos y, con 15 errores, de 24 horas (las quita otro ADMIN al restablecer); el TOTP no protege de una página falsa que pida el código en el momento; los 90 días del registro se purgan al anotar otro evento.
- **Ideas anotadas, sin hacer:** recordar dispositivo, botón que abra la app autenticadora, pedir código al cambiar la contraseña, ver el registro en el panel.

## La app en el navegador (25/12/2026, rama `feature/app-web`)

- La app de campo se publica como app web instalable (`app.aedex.app`, servicio `app-web`), con el mismo servidor, cuentas y datos. La vista pública del panel la enlaza.
- Abre sin señal (service worker, solo en la compilación web). La cola admite varias pestañas sin duplicar ni revivir envíos y reabre IndexedDB si iOS la cierra. No cambian el esquema local, el servidor ni el gateway.
- Google en la app instalada del iPhone, por redirección; se puede apagar con `REDIRECCION_PERMITIDA`.
- **Sin probar en un iPhone real:** añadir a inicio, zonas seguras, teclado, cámara y permisos, Google, borrado de datos por iOS y cortes en segundo plano.
- **Al desplegar:** registro DNS `app`, `DOMINIO_APP` en el `.env` y la URI de redirección en Google ([DESPLIEGUE.md](DESPLIEGUE.md#actualizar-a-la-app-en-el-navegador-appaedexapp)).
- **Ideas anotadas, sin hacer:** que el QR leído con la cámara del iPhone abra la ovitrampa en la app; enlace a la app en «Sin acceso» del panel; contraseña para cuentas creadas solo con Google; notificaciones web.

## Despliegue de diciembre (26/12/2026)

- **En producción** la versión `f2b8cfd` (PR 11 a 14): [aedex.app](https://aedex.app) y [app.aedex.app](https://app.aedex.app). Verificación en dos pasos voluntaria y Google abierto a cualquier cuenta.
- **Antes:** instantánea del disco, respaldo restaurado en la PC y, sobre esa copia, ensayo de la actualización, de dos resembrados seguidos y de la vuelta a la versión anterior. Los registros propios y los QR que ya existían quedaron idénticos (`scripts/huella-datos.sh`).
- **Comprobado desde fuera:** certificados, cabeceras, 401 sin sesión, solo los puertos 22, 80 y 443, y la app web abriendo sin señal en Chrome.
- **APK 1.1.0** firmada con llave propia, descargable desde la web («Descargar para Android»).
- **Probado a mano:** Google con una cuenta de supervisión que ya existía (pide la contraseña una vez y conserva el rol) y con una cuenta nueva (pregunta antes de crearla y entra como ciudadanía).
- **Datos:** gaceta SE 49, clima y pronóstico al día; 185 ovitrampas simuladas en los 14 cantones, `verificar` 11 de 11, y ningún registro propio ni QR anterior cambió.
- **Falta:** el resto de las pruebas a mano (Android e iPhone), un segundo ADMIN y guardar en 1Password la llave de la APK (`aedex-release.jks`, hoy en una sola PC) y el `.env` nuevo de la VM.
- **Para la defensa:** resembrar el día anterior. El pronóstico termina el 23/01/2027; si es después, cargar antes una gaceta nueva y reentrenar.

## Datos de demostración realistas (26/12/2026, rama `feature/datos-realistas`)

La demostración parece usada durante 17 semanas por 50 personas inventadas. En producción desde el 26/12/2026 (abajo). Detalle en [DATOS-DEMO.md](DATOS-DEMO.md).

- **Cuentas:** 2 de supervisión, 8 técnicos y 40 de ciudadanía (`scripts/cuentas-demo.ps1`), con claves que solo están en `.env`.
- **Cronología:** instalación escalonada, visitas de lunes a viernes en horario laboral y sin feriados, reportes con historial de revisión y alertas a la hora de su visita.
- **Fotos:** las 18 de reportes y 4 de ovitrampas (hechas con IA). Si falta una, la carga se detiene sin borrar nada.
- **Limpieza:** `scripts/limpiar-pruebas.ps1` quita los restos de pruebas, con respaldo restaurado de prueba (`scripts/probar-respaldo-local.ps1`) y lista previa.
- **Rótulos:** «simulado» sale solo en el pie fijo, el portal público y los CSV.
- **Códigos:** con `MOSTRAR_ETIQUETA_SIMULADO=false`, el panel y la app enseñan `CHILLA-10` en lugar de `SIM-CHILLA-10`. El código guardado y el QR no cambian; en el panel, buscar funciona con y sin el prefijo.
- **Asignar parroquias a cada técnico:** hecho después ([abajo](#fotos-técnicos-y-roles-26122026-rama-featurefotos-asignacion)).

### En producción (26/12/2026, PR 17 a 20)

- **Desplegado** el pulido visual, el nivel de dengue en la portada y los datos realistas. APK 1.2.0 (`versionCode 3`), con la misma firma que la 1.1.0, publicada en la web.
- **Guiones del servidor:** `cuentas-demo.sh`, `limpiar-pruebas.sh`, `probar-respaldo.sh` y `datos-demo.sh` ampliado. Se ensayaron en la PC con una copia de producción antes de usarlos.
- **Limpieza:** 33 registros de prueba, con respaldo restaurado de prueba y lista aprobada. Quedan 3 cuentas propias y las 50 inventadas.
- **Datos:** `verificar` 13 de 13, con 2.493 visitas y 125 reportes hasta el 26/12/2026; ningún registro propio ni etiqueta cambió (`huella-datos.sh`). 12 etiquetas sin instalar, OV-0001 a OV-0012.
- **`MOSTRAR_ETIQUETA_SIMULADO=false`** en la VM: volver a `true` después de la defensa.
- **Caduca:** el nivel de la portada se ve hasta el 23/01/2027 a las 19:00. El día antes de la defensa, [repetir la carga](DESPLIEGUE.md#repetir-la-carga-el-día-antes-de-la-defensa).
- **Probado a mano por el usuario:** las pruebas básicas de portada, panel y app salieron bien, y la APK 1.2.0 se instaló encima de la anterior y entra con correo y con Google.

**Pendiente:**

- ~~No se ven las fotos en producción~~: resuelto y desplegado ([abajo](#fotos-técnicos-y-roles-26122026-rama-featurefotos-asignacion)).
- **La VM sigue encendida** (unos 2,30 USD al día): apagarla desde el portal cuando se terminen las revisiones.
- **`.env` de la VM:** se bajó una copia a la PC; falta pasarla a un lugar seguro y borrarla de Descargas.
- **Fecha de la defensa** sin definir. Si el 15/01/2027 sigue así, o es posterior al 23/01/2027, cargar una gaceta nueva y reentrenar.
- **Después de la defensa:** `MOSTRAR_ETIQUETA_SIMULADO=true` y `docker compose up -d api-gateway`.

## Fotos, técnicos y roles (26/12/2026, rama `feature/fotos-asignacion`)

Hecho, probado y **en producción** desde el 26/12/2026 (abajo).

- **Fotos:** estaban guardadas, pero varias pantallas no las pedían. Ahora salen en miniatura y se amplían: en el panel, en Inspecciones, Reportes y la ficha de la ovitrampa; en la app, en el historial y las ovitrampas del técnico (solo las suyas) y en el reporte del ciudadano (solo los propios). Siempre con sesión.
- **Quién instaló cada ovitrampa:** nombre, fecha y sitio en Ovitrampas, con filtro por técnico.
- **Parroquias por técnico:** pestaña «Técnicos» en el panel y «Mis parroquias» en la app, con «Ver todas». La asignación inicial sale de las visitas de demostración y está aplicada en local y en producción ([DATOS-DEMO.md](DATOS-DEMO.md#quién-visita-qué)).
- **Cambio de rol de la ciudadanía** a técnico o supervisión desde Usuarios, con sus parroquias en el mismo paso, y vuelta atrás para quien entra solo con Google. La persona tiene que entrar de nuevo.
- **Verificación en dos pasos** para cuentas sin contraseña: se confirma con Google.
- **Esquema:** colección `asignaciones` en `inspection_db` y `V4__personal_con_google.sql` en `auth_db`. **Gateway:** una ruta, `/api/asignaciones`.
- **Aula:** instalar una etiqueta y visitarla enseguida funciona con la regla de 30 m ([DATOS-DEMO.md](DATOS-DEMO.md#instalar-y-visitar-en-el-aula)).
- **App 1.3.0** (`versionCode 4`): publicada en la web, con la misma firma que la 1.2.0. Quien tenga la 1.2.0 puede seguir usándola, sin las novedades.
- **Falta probar a mano:** el GPS dentro del aula (para instalar hacen falta 15 m de precisión o menos).

### En producción (26/12/2026, PR 22)

- **Desplegado** `main` (`07aee2a`), con `V4` aplicada. Se partía de `c164a87`, cuyas imágenes quedaron en la VM como `:previa`. Pasos y vuelta atrás en [DESPLIEGUE.md](DESPLIEGUE.md#actualizar-a-las-fotos-los-técnicos-y-los-roles).
- **Respaldo** `20261227T023353Z`, en la VM y en Azure, restaurado aparte con los mismos conteos en 40 tablas y colecciones. Sin instantánea del disco, porque la VM no se apagó.
- **Datos:** no se borró ni se recargó nada. Ningún registro falta ni cambió; solo se añadieron las 8 asignaciones y la fila de la migración.
- **Asignación inicial** aplicada a los 8 técnicos tras comprobar que coincidía con la tabla de [DATOS-DEMO.md](DATOS-DEMO.md#quién-visita-qué).
- **Verificación en dos pasos:** sigue siendo voluntaria (`SEGUNDO_FACTOR_OBLIGATORIO` vacío).
- **Probado por el usuario:** la versión en local antes de desplegar, y la APK 1.3.0 firmada en su teléfono contra producción.
- **`huella-datos.sh comparar`** se detenía sin dar el resultado cuando aparecía una tabla nueva: corregido.
