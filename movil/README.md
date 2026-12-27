# App de campo (Ionic + Angular + Capacitor)

El técnico inicia sesión, ve las ovitrampas de su ruta, lee la etiqueta (QR, o a mano como último recurso), registra la inspección con foto y GPS, y la app la envía a inspection-service. Sin señal queda en el teléfono y se envía al volver la conexión.

No va en docker-compose. Necesita el backend arriba (`docker compose up -d --build` en la raíz) y un usuario `TECNICO`, `SUPERVISOR` o `ADMIN`. Para datos de demostración: `powershell -ExecutionPolicy Bypass -File scripts/demo-inspeccion.ps1` (el usuario de prueba está en ese script).

## Correr en el navegador

El servidor de desarrollo queda en `http://localhost:8100` y reenvía `/api/*` a los servicios (`proxy.conf.js`).

### Con el Node del equipo

Requiere Node 22.22.3 o superior (o 24.15+); la CLI de Capacitor (`npx cap …`) exige además Node 24. Desde `movil`:

```powershell
npm install
```

```powershell
npx ionic serve
```

`npm start` hace lo mismo sin la CLI de Ionic.

### Con Docker

Desde la raíz:

```powershell
docker run --rm -it --init -p 127.0.0.1:8100:8100 -v "${PWD}/movil:/app" -v vectortrack-mobile-node-modules:/app/node_modules -e API_HOST=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npx ng serve --host 0.0.0.0 --poll 2000"
```

### Probarlo en el navegador

1. Entrar con el técnico.
2. «Escanear» → «¿No puedes escanear?» y pegar la URL de la etiqueta (la que muestra el script de demostración), o escanear el QR con la cámara.
3. Para la ubicación, en las herramientas del navegador: **Sensores → Ubicación** y poner las coordenadas de la trampa (la de demostración: `-3.2581, -79.9554`). La geocerca es de 30 m.
4. «Enviar inspección» y confirmar. Para probar sin señal: **Red → Sin conexión**, confirmar, y volver a conectar.

Lo que se escribe en el formulario se guarda solo como **borrador** (uno por ovitrampa y usuario, sin la ubicación, que se vuelve a medir). Con todos los campos pasa a **listo para enviar**; al confirmar entra en la cola y, aceptado por el servidor, figura en «Cola» como **enviada**. Admite hasta 4 fotos, reducidas a 1280 px. Una rechazada se puede «Corregir», que la devuelve a borrador. Con «Envío automático» apagado (Más → Avanzado), la cola espera a «Enviar ahora».

La cola separa lo que **necesita tu atención** (rechazado, con su motivo y «Corregir»), lo que está **por enviar** (con el motivo de la espera), los borradores y, plegadas, las enviadas. Solo lo primero va en rojo.

### Modo demostración (para presentar)

1. «Más» → «Avanzado» → activar **Datos de demostración** y **Simular sin señal**.
2. En «Hoy», inspeccionar `OV-D01` y `OV-D04`: quedan en la cola.
3. En el mismo sitio, apagar **Simular sin señal**: la cola se envía sola; `OV-D04` queda rechazada a propósito y aparece en «Cola», en «Necesita tu atención».

Las ovitrampas son simuladas y sus inspecciones no llegan al servidor. Las visitas y la cola se guardan en el teléfono: para repetir el recorrido desde cero el mismo día, borrar los datos del sitio (o de la app).

En un navegador de escritorio la app se muestra dentro de un marco de teléfono (al final de `src/global.scss`); en el teléfono ocupa toda la pantalla.

### Cookies de `localhost`

El navegador comparte las cookies de `localhost` entre todos los puertos, así que la app recibe las de otros proyectos. El proxy no las reenvía (las APIs usan token), porque auth-service rechaza con 400 las cabeceras de más de 8 KB. Tras cambiar `proxy.conf.js`, reiniciar `ionic serve`. Si las cookies pasan de 16 KB, el que rechaza es el propio servidor de desarrollo (431): borrar los datos del sitio `localhost` o usar una ventana privada.

### API gateway (único destino)

Todo `/api` va al [gateway](../servicios/ms0-gateway/README.md) (puerto 8080); la app ya no llama a los servicios por separado. En el navegador `proxy.conf.js` reenvía a `http://localhost:8080`; para otro destino: `$env:API_GATEWAY = "http://otro:8080"; npx ionic serve`. En Android las URL son absolutas (`environment.gateway`).

### Etiqueta «SIMULADO»

La app lee `GET /api/config` del gateway al arrancar y guarda el valor. Si nunca pudo leerlo, muestra la etiqueta. El pie «Demo académica · reportes e inspecciones simulados» está siempre. Cómo cambiarlo: [DISENO.md](../docs/DISENO.md#etiqueta-simulado).

## La app publicada en el navegador

Para iPhone (y cualquier navegador) la misma app se sirve como app web instalable, en `https://app.aedex.app` en producción y en `http://localhost:8089` con Docker:

```powershell
docker compose up -d --build app-web
```

`npm run build:web` compila en `dist/web` con service worker (abre sin señal); `npm run build` y `build:usb` no lo llevan, así que la APK no cambia.

- `pwa/`: manifiesto, iconos y `sw.js`, que envuelve al service worker de Angular para que `/api` y lo de otros sitios no pasen por él.
- Una versión nueva se descarga aparte y aparece «Actualizar»; la cola (IndexedDB) no se toca.
- Cambia en el navegador: no hay «Solo Wi-Fi», aviso de ovitrampas sin lectura ni (en iPhone) vibración; la foto se toma con el selector del sistema (cámara o galería), y en iPhone «Descargar mis datos» abre la hoja de compartir.
- Google en la app añadida a la pantalla de inicio del iPhone va por redirección (`core/google-redireccion.ts`). **No está probado en un iPhone real.**

`/instalar` es pública y enseña los pasos para dejarla en la pantalla de inicio. Es a donde llega un iPhone o iPad desde el botón «Instalar la app» de `aedex.app`.

## Instalar y reubicar ovitrampas

Al leer un QR, la app decide: trampa conocida, abre la inspección; sin instalar, abre **Instalar** (técnico); sin conexión y desconocida, pregunta si se acaba de colocar.

- **Instalar** mide el GPS de 10 a 30 s, se queda con la mejor lectura y exige la precisión del servidor (la última recibida, o 15 m). Funciona sin señal: queda en la cola y, hasta enviarse, esa trampa no se puede inspeccionar.
- **Reubicar** (solo supervisión): «Más» → «Escanear ovitrampa» → «Reubicar aquí». Exige conexión.

## Mapa, historial y búsqueda

- **Mapa:** Leaflet con teselas de OpenStreetMap y atribución visible. Marcadores con forma y signo además del color. Solo pide las teselas que se ven, con la pestaña abierta; las vistas quedan en Cache Storage (30 días, 400 como máximo), según la [política de teselas de OSM](https://operations.osmfoundation.org/policies/tiles/). Sin conexión queda la lista por distancia. El mapa ocupa al menos media pantalla y la lista va en un panel plegable; las trampas que se encimarían se agrupan y, desde el zoom 18, se abren en círculo.
- **Parroquia:** «Hoy», el mapa y Revisión se filtran por parroquia, y el mapa dibuja los contornos oficiales (CONALI) y, si están, los de las urbanas (Prefectura de El Oro). Sin señal usa la última copia. No sale en el modo demostración ni para ciudadanía, que sigue por cantón.
- **Mis parroquias:** el técnico abre «Hoy» y el mapa con las que le asignó supervisión; el mismo botón ofrece «Ver todas». Sin asignación ve todas, con una nota. La lista se guarda para usarla sin señal. Es solo un filtro: escanear un QR de otra zona funciona igual.
- **Fotos:** el técnico ve las de sus visitas en el historial y al abrir una ovitrampa («Tus fotos anteriores»); la ciudadanía, la de su reporte. Miniatura que se amplía al tocarla (`componentes/fotos.ts`). Necesitan conexión y no se guardan.
- **Historial** (desde «Más»): las inspecciones propias aceptadas por el servidor y «Mis números» (hoy, semana, total, con huevos y huevos contados). Necesita conexión.
- **Código de trampa:** en «Hoy» y en el historial filtra por nombre o identificador.
- **Cómo llegar:** botón grande (`componentes/como-llegar.ts`, lógica en `core/como-llegar.ts`) en la ficha de inspección de una ovitrampa, con sus coordenadas en texto debajo, y en el detalle de un reporte para supervisión, con el punto de unos 100 m. Abre `https://www.google.com/maps/dir/?api=1&destination=LAT,LNG` (Google Maps en modo ruta o, si no está, el navegador) y, solo en el teléfono, «Abrir en otra app de mapas» con `geo:LAT,LNG`, que deja elegir la app. No usa claves, servicios de pago ni plugins: Capacitor entrega el enlace a Android. Si el reporte tiene ubicación aproximada, avisa antes («Esta ubicación es aproximada, confírmala antes de ir») y deja continuar; sin conexión lo dice y deja abrir igual.

**Cobertura de la semana:** bajo el avance del día, «Hoy» dice cuántas ovitrampas se han visitado esta semana (`GET /api/trampas/cobertura`, contado en el servidor, no en el teléfono). No aparece en el modo demostración.

## Más (ajustes)

Es la última pestaña. De arriba abajo: quién eres, las herramientas de tu rol, Preferencias, Mi cuenta y mis datos, Ayuda, **Avanzado** (plegado) y «Cerrar sesión». Lo elegido se guarda en el teléfono (`@capacitor/preferences`) y se copia a `localStorage` para que un script de `src/index.html` lo aplique antes del primer pintado, sin parpadeo. Ese script repite la regla de `visual()` (`core/tema.ts`): al cambiar una, cambiar la otra.

| Ajuste | Qué hace |
|---|---|
| Tema | Sistema (sigue al teléfono sin reiniciar), Claro u Oscuro |
| Tamaño de letra | Normal, Grande o Muy grande; multiplica `--escala-letra` en `theme/tokens.css` (va en rem) |
| Alto contraste | Texto y bordes en negro o blanco puro (clase `vt-contraste`) |
| Reducir animaciones (Avanzado) | Mientras no se toque, sigue `prefers-reduced-motion` |
| Vibración (Avanzado) | Al leer una etiqueta y al guardar. La app no emite sonidos |
| Envío (Avanzado) | Wi-Fi y datos, o solo Wi-Fi (solo en Android; «Enviar ahora» envía igual), calidad de las fotos (normal 1280 px / ahorro 1024 px) y envío automático |
| Permisos (Avanzado) | Estado de cámara y ubicación; en Android, botón a los ajustes del sistema |
| Según el rol | Cantón (ciudadanía), días sin lectura 3/7/14 (técnico), estado con el que abre la bandeja (supervisión) y «No publicar mis fotos» por defecto (ciudadanía). Van en `core/preferencias.ts` |
| Mi cuenta y mis datos | Cambiar nombre, cambiar contraseña (pide la actual) y, solo ciudadanía, **Eliminar mi cuenta** (pide la contraseña o, si la cuenta no tiene, confirmar con Google: lo comprueba, borra los reportes con sus fotos y por último la cuenta; si falla a medias se repite sin error y al terminar quita de este teléfono la cola, los borradores, el cantón y el recordatorio de esa persona). «Descargar mis datos» (JSON sin token ni contraseñas). El personal pide la baja a la administración |
| Recordatorios | Ciudadanía: recordatorio semanal (activar, día y momento). Técnico: aviso a las 8:00 si hay ovitrampas sin lectura (se calcula al abrir Hoy). Ambos son notificaciones locales, solo Android, programadas con `isExactNotification: false` (si no, el plugin lleva a «Alarmas y recordatorios», donde el permiso está bloqueado porque `SCHEDULE_EXACT_ALARM` se quitó a propósito). Solo se pide el permiso de notificaciones; si se deniega, la app lo explica y ofrece «Abrir ajustes» (los de notificaciones de la app) |
| Ayuda | Volver a ver la bienvenida, escribir al contacto que publica el gateway (`CONTACTO_APP`), fuentes de los datos y aviso de privacidad (`/privacidad`) |
| Datos guardados (Avanzado) | Borra la ruta y las zonas descargadas y las marcas de lo enviado. No borra la cola sin enviar |
| Modo demostración (Avanzado) | Datos simulados y «sin señal» simulado |
| Diagnóstico (Avanzado) | Versión (de `package.json`), conexión, cola, espacio usado y licencias |

**Barra de estado en Android.** La barra superior usa la superficie del tema: iconos oscuros en claro y claros en oscuro. Hasta Android 14 la app fija además ese color de fondo; desde Android 15 el sistema no lo permite y se ve la barra de la app por detrás. Sin probar en un teléfono.

«Abrir ajustes del teléfono» usa un plugin propio (`android/app/src/main/java/ec/vectortrack/campo/AjustesSistemaPlugin.java`), sin dependencias nuevas.

## Entrar con Google

El botón aparece solo si auth-service tiene `GOOGLE_CLIENT_ID` (`POST /api/auth/google/inicio`). En el navegador es el botón oficial de Google; en Android, `@capawesome/capacitor-google-sign-in` (Credential Manager), con el mismo ID de cliente **web**. Android exige además un cliente OAuth de tipo Android con el paquete `ec.vectortrack.campo` y la huella SHA-1 de la llave que firma el APK: otra PC u otra llave necesitan su propio cliente. Si la huella no coincide, Google falla con un error general, no con uno que lo explique.

- Sin cuenta, pregunta antes de crear una de ciudadanía. Si el correo ya tiene cuenta, pide su contraseña una vez y las une.
- Una cuenta sin contraseña no ve «Cambiar contraseña» y confirma «Eliminar mi cuenta» con Google.
- El aviso de privacidad (`cuenta/privacidad.textos.ts`) es copia idéntica del panel: cambiar los dos.

## Verificación en dos pasos

Solo supervisión y administración. Se gestiona en **Más → Mi cuenta y mis datos**. Al entrar, con contraseña o Google, pide el código o, si el rol la exige, la activa allí mismo; hasta terminar no hay sesión ni token guardado. El QR se dibuja en el teléfono y, si la app autenticadora está en el mismo, se copia la clave. Quien entra solo con Google confirma con Google donde a los demás se les pide la contraseña. Técnicos y ciudadanía no ven nada de esto: la cola y el envío no cambian. Pruebas en el teléfono: [PRUEBA-MOVIL.md](../docs/PRUEBA-MOVIL.md#verificación-en-dos-pasos).

## Cuenta desactivada o con otro rol

La cola se guarda por usuario en IndexedDB; ni cerrar sesión, ni un 401, ni la desactivación la tocan.

| Caso | Qué se ve | Qué pasa con lo guardado |
|---|---|---|
| Desactivada | En la siguiente petición, el login con «Tu cuenta cambió»; al intentar entrar, «Tu cuenta está desactivada» y cuántos registros hay sin enviar en el teléfono (de todas las cuentas que lo usen) | Intacto, sin enviar. Sin señal se puede seguir capturando |
| Reactivada | Entra normal | Sale solo, si no pasaron 7 días desde la captura |
| Pasa a supervisión o administración | Entra con su rol nuevo; «Más» muestra una fila «Cola» mientras haya algo guardado | Las inspecciones salen. Las instalaciones quedan «En espera»: tag-service solo las acepta de un técnico |
| Vuelve a ser técnico | Entra normal | Las instalaciones salen solas |
| Ciudadanía pasa al equipo | Entra con su rol nuevo | Los reportes sin enviar esperan y salen si vuelve a ciudadanía |

Pasados los 7 días el servidor las rechaza, pero siguen en el teléfono: se puede subir `MAX_DIAS_OFFLINE` un tiempo en el servidor y pulsar «Reintentar». Desinstalar la app o borrar sus datos elimina la cola sin remedio.

## Ciudadanía

Una cuenta `CIUDADANO` (se crea en «Crear cuenta», desde la entrada) entra en `/ciudadano`: Inicio, Reportar, Mis reportes y Más; Prevención y Mi patio se abren desde Inicio. Reportar son tres pasos: qué tiene agua, dónde está, y revisar y enviar. Prevención abre con una línea sobre la situación del dengue en el país, sin cifras (`/api/datos/situacion/ciudadano`); sin conexión no se muestra. Los reportes usan la misma cola que las inspecciones y van a `/api/inspecciones/reportes`. La ubicación se redondea a 3 decimales (unos 100 m) antes de guardarse. El rol se comprueba en el servidor; las guardas de la app solo eligen la pantalla.

**Gestionar los reportes propios.** «Mis reportes» abre el detalle de cada enviado (`mis-reportes/:id`). Mientras no esté atendido, descartado ni anulado se puede **Editar** (tipo, cantón, zona, quitar la foto) o **Anular**, que no borra: el registro queda como «Anulado», sin foto y sin contar. Borrar de verdad es solo «Borrar todos mis reportes enviados» o eliminar la cuenta.

- **Enviado:** editar y anular exigen conexión (no se encolan: al volver la señal podría estar atendido). Se manda la `version` que se estaba viendo; un 409 dice si lo atendieron o si cambió desde otro teléfono.
- **Sin enviar:** se edita en la cola con el mismo `id`, también sin conexión, o se descarta. Si justo estaba saliendo, se espera y el cambio va al servidor.
- **Llegó sin respuesta y luego se editó:** el reenvío devuelve la copia vieja, así que la app manda el cambio aparte; si ya no se admite, queda en «Necesita tu atención».

## Registro del teléfono

`capacitor.config.ts` lleva `loggingBehavior: 'none'` para que la ubicación que devuelve el GPS no quede en logcat. Para depurar un APK se puede poner `'debug'` sin subir el cambio (la prueba `capacitor.test.mjs` lo exige en `'none'`). Aplica tras `npx cap sync android`.

## Pruebas

Unitarias (Vitest + jsdom). Desde la raíz:

```powershell
docker run --rm -v "${PWD}/movil:/app" -v vectortrack-mobile-node-modules:/app/node_modules -w /app node:24-alpine sh -c "npm ci && npm test && npx ng build"
```

## Compilar el APK con Android Studio

La carpeta `android/` ya está creada y sincronizada (`cap add android`, `cap sync`). Usa `minSdk 26` (Android 8), `compileSdk 37`, Android Gradle Plugin 9.4 y Java 21.

1. **Instalar o actualizar Android Studio** a la última versión estable (<https://developer.android.com/studio>), que trae el JDK. En el primer arranque, completar el asistente para que descargue el SDK y aceptar sus licencias.
2. **SDK Manager** (*Tools → SDK Manager*): instalar *Android 37* (SDK Platform), *Android SDK Build-Tools* y *Android SDK Platform-Tools*.
3. **Preparar la web y sincronizar.** Gradle lee los plugins de `node_modules`, así que `npm install` en el equipo es obligatorio. Desde `movil`:

   ```powershell
   npm install
   ```

   ```powershell
   npm run build:usb
   ```

   `build:usb` es para probar con el cable (`http://localhost:8080`). `npm run build` apunta a **producción** (`https://aedex.app`; ver [DESPLIEGUE.md](../docs/DESPLIEGUE.md#12-la-app-del-teléfono)).

   Luego `cap sync`, que copia la web al proyecto Android. Con Node 24 o superior:

   ```powershell
   npx cap sync android
   ```

   Con Node 22 ese comando falla (`The Capacitor CLI requires NodeJS >=24.0.0`); hacerlo con Docker, desde `movil`:

   ```powershell
   docker run --rm -v "${PWD}:/app" -v vectortrack-mobile-node-modules:/app/node_modules -w /app node:24-alpine sh -c "npm ci && npx cap sync android"
   ```

4. **Abrir el proyecto**: en Android Studio, *File → Open* y elegir `movil/android` (con Node 24 vale también `npx cap open android`). Esperar a que termine *Gradle Sync* (la primera vez descarga dependencias y tarda).
5. **Compilar** para el cable exige `-PaedexUsb` (sin eso el APK no admite HTTP y no llega a la PC): `cd android; .\gradlew.bat assembleDebug -PaedexUsb`. Desde Android Studio, añadir `-PaedexUsb` en *Settings → Build, Execution, Deployment → Compiler → Command-line Options*, y quitarlo antes de compilar para producción. Después, menú *Build → Generate App Bundles or APKs → Generate APKs* (en versiones anteriores, *Build → Build APK(s)*).
6. El APK queda en `movil/android/app/build/outputs/apk/debug/app-debug.apk`. La que se publica en `https://aedex.app` es la *release* firmada con la llave propia: [DESPLIEGUE.md](../docs/DESPLIEGUE.md#publicar-la-apk).

### Instalarlo y conectarlo con el backend

El gateway solo escucha en `127.0.0.1` de la PC, y la app compilada con `build:usb` apunta a `localhost:8080` (`src/environments/environment.usb.ts`). Con `adb reverse`, ese `localhost` del teléfono o del emulador es la PC, sin abrir puertos a la red. **Con el gateway basta un solo `adb reverse`.**

En el teléfono: activar *Opciones de desarrollador → Depuración por USB* y conectarlo. Luego:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
```

```powershell
& $adb install -r android\app\build\outputs\apk\debug\app-debug.apk
```

```powershell
& $adb reverse tcp:8080 tcp:8080
```

`adb reverse` se pierde al desconectar el cable: repetirlo. Para probar sin señal en el teléfono no basta el modo avión (el cable sigue dando acceso a la PC): desconectar además el USB, registrar, volver a conectar, repetir el `adb reverse` y pulsar «Cola → Enviar ahora».

Hay dos destinos: `npm run build` (producción, `environment.prod.ts`) y `npm run build:usb` (la PC por cable, `environment.usb.ts`); tras cualquiera, `cap sync` (paso 3). El HTTP sin TLS solo se permite en una compilación de depuración hecha con `-PaedexUsb`.

## Icono y pantalla de inicio

La marca es la del panel (`web/src/app/ui/logo.ts`): una loma en curvas de nivel que también es una A, con el agua como travesaño. Las fuentes del icono están en `assets/`. La pantalla de inicio no usa imágenes: es `res/drawable/splash_icono.xml` con los colores de `res/values/splash_colors.xml` y `res/values-night/`. El favicon y los iconos del panel (`web/public/`) usan el mismo trazo y los mismos colores.

Para regenerar el icono de Android tras cambiar las fuentes (desde `movil/`):

```powershell
docker run --rm -v "${PWD}:/app" -w /app node:24-alpine npx --yes @capacitor/assets@4.0.0 generate --android
```

La herramienta deja además restos que aquí se quitan: reformatea `AndroidManifest.xml` (revertir), crea `mipmap-ldpi/` y los `ic_launcher_background.png`, y cambia `mipmap-anydpi-v26/*.xml` para usarlos (el fondo es el color `ic_launcher_background`).

## Estructura

| Carpeta | Contenido |
|---|---|
| `src/app/core` | Sesión, guard por rol, interceptores, trampas, nombres de zona, visitas del día, conexión, el «volver» de Android (`volver.ts`: pulsa la flecha de la pantalla), ajustes, tema, permisos y borrado de datos. `core/demo/`: modo demostración |
| `src/app/etiquetas` | Pantalla de lectura, `CanalLectura` (QR; NFC preparado pero sin conectar) y lectura de la URL |
| `src/app/inspeccion` | Formulario de inspección y su validación, cámara, GPS y vibración |
| `src/app/instalacion` | Pantalla de instalar y reubicar, medidor del GPS y límite de precisión |
| `src/app/cola` | Cola en IndexedDB, sincronizador, estado que se muestra, motivo de la espera (`espera.ts`) y pantalla Cola |
| `src/app/componentes` | El aviso flotante único (`aviso.ts`, con `deslizar.ts` para quitarlo a un lado y `turno-avisos.ts` para que salga uno a la vez), el aviso de envío y conexión (`franja-sync.ts`), la confirmación, «Cómo llegar» y el rótulo de demostración |
| `src/app/ruta` | Pantalla «Hoy», estado de cada ovitrampa, progreso y filtros |
| `src/app/historial` | Historial propio y «Mis números» |
| `src/app/cuenta` | Entrada, registro, Más (`ajustes.page`), avisos, privacidad y «Sin acceso» |
| `src/app/ciudadano` | Inicio, Reportar (iconos propios en `icono-criadero.ts`), Mis reportes, Prevención y Mi patio |
| `src/app/paginas` | Armazón de las pestañas, que cambian con el rol (`core/pestanas.ts`): ciudadanía, Inicio, Reportar, Mis reportes y Más; técnico, Hoy, Escanear, Cola y Más (el mapa y el historial están dentro de Más); supervisión y administración, Revisión, Métricas y Más. Arriba va el aviso único de envío y conexión (`componentes/franja-sync.ts`): sin conexión, por enviar o con algo por corregir; se cierra con la X o deslizándolo |
| `src/theme` | `tokens.css` (colores, espacios y letra, los del panel con un tema claro más contrastado) y `variables.scss` (variables de Ionic). `diseno.test.mjs` comprueba contraste, toques y que no haya valores sueltos |

Para conectar NFC: implementar `disponible()` y `leer()` en `CanalNfc` (`etiquetas/canales.ts`); la URL grabada es la misma que la del QR.

## Limitaciones

- **Ubicación sin GPS:** si en unos 12 s no hay ubicación, el reporte ofrece la última ubicación conocida (guardada en el teléfono, redondeada a ~100 m, se borra al eliminar la cuenta) o el centro del cantón elegido. Queda marcado «Ubicación aproximada» en el teléfono y viaja al servidor como `ubicacion_aproximada: true` (opcional; con GPS no se manda). Supervisión lo ve en la bandeja y en el detalle. Corregir con una ubicación nueva de GPS quita la marca. Elegir el punto en un mapa no está: sin conexión no hay teselas; queda para la Fase B (mapa sin conexión).
- **Decisión (Fase A): la app va fija en vertical** (`android:screenOrientation="portrait"` en la actividad). En horizontal la barra inferior ocupaba más de media pantalla; el diseño adaptable queda para la Fase B.
- **«Cómo llegar»:** al abrir el mapa, Google (o la app de mapas que se elija) recibe solo las coordenadas del destino. Sin conexión, la app de mapas solo guía si tiene descargado el mapa de la zona. Si no hay ninguna app que abra el enlace `geo:`, Android no avisa y no pasa nada: por eso el botón principal usa el enlace `https`. Que Google Maps abra en modo ruta solo se comprueba en un teléfono.
- En el navegador no hay NFC, y la cámara depende de que el navegador dé permiso.
- Si Android cierra la app mientras está abierto el lector o la cámara, esa lectura o foto se pierde.
- Las inspecciones de más de 7 días sin enviar las rechaza el servidor.
- El token de sesión va en el Keystore de Android (`capacitor-secure-storage-plugin`; sin probar en un teléfono todavía; en el navegador queda en `localStorage`, solo para desarrollo). Si el almacén de claves no arranca, el plugin guarda sin cifrar y no avisa. La cola se guarda sin cifrar en el almacenamiento privado de la app; `allowBackup` está en `false`.
- La CLI de Capacitor 9 requiere Node 24; con Node 22, `cap sync` se hace con Docker (paso 3).
- En Android el aviso de permiso de ubicación denegado puede llegar en inglés desde el plugin (sin comprobar en un teléfono).
- La sincronización solo ocurre con la app abierta.
- En el navegador no se distingue Wi-Fi de datos móviles: «Solo Wi-Fi» no tiene efecto.
- La pantalla de arranque nativa de Android no sigue el tema elegido en Más.
- La política de privacidad es un borrador, no un texto legal revisado.
