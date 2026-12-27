# Panel web

Angular 22 (standalone, zoneless) con Leaflet. Para supervisión y administración: habla solo con el API gateway.

Hecho: entrada, navegación por rol, Ovitrampas, Resumen semanal con gráficos, mapa de análisis de la geobase **simulada**, Alertas en vivo, Inspecciones, Pronóstico, Ajustes y Usuarios (solo ADMIN).

Sin sesión, `/` es la **vista pública** (`features/publico/`): mapa por cantón o parroquia, casos por semana, consejos y qué dato es real y cuál simulado. Con sesión, `/` es el Resumen. El mapa es un SVG propio, sin Leaflet ni teselas, para que la IP de quien visita no llegue a un proveedor de mapas. Su periodo son 4 semanas cerradas y el del Resumen, una: el color de un cantón puede no coincidir.

También sin sesión: `/privacidad` y `/eliminar-cuenta` (explica cómo borrar la cuenta desde la app; no pide ni recibe datos).

Criterios visuales (colores, escala de letra y espacios, composición): [docs/DISENO.md](../docs/DISENO.md).

## Ejecutar

Requiere el stack levantado (`docker compose up -d --build`).

```powershell
cd web; npm install; npm start          # desarrollo: http://127.0.0.1:4200
docker compose up -d --build panel-web       # nginx: http://127.0.0.1:8088
powershell -ExecutionPolicy Bypass -File scripts/demo-inspeccion.ps1   # cuentas y datos de demostración
docker compose exec inspection-service node dist/geolab/sembrar.js     # geobase simulada
```

Las cuentas de demostración están en los parámetros de `scripts/demo-inspeccion.ps1`.

## API en desarrollo

El panel llama a `/api` en su propio origen (`apiBase` vacío en `public/config.json`) y `ng serve` lo reenvía al gateway con `proxy.conf.js`, así que no hay CORS y se puede abrir desde cualquier navegador de este equipo por `http://127.0.0.1:4200` o `http://localhost:4200`. El destino es `http://127.0.0.1:8080`; para otro:

```powershell
$env:API_GATEWAY = 'http://127.0.0.1:9080'; npm start
```

El proxy no reenvía cookies. `ng serve` escucha solo en este equipo, no en la red local. Producción no cambia: allí reenvía nginx.

## Pruebas

```powershell
cd web; npm test; npx ng build
```

`npm test` corre primero las pruebas de `node:test` (reglas de diseño, proxy, relieve de El Oro y arranque de la apariencia) y luego las de Angular.

## Resumen y Ajustes

- **Resumen:** semana epidemiológica (domingo a sábado) de la última fecha con datos; focos, huevos y ovitrampas con focos salen de la geobase simulada, y las alertas críticas y altas, de notification-service. Las intervenciones de la demostración salen marcadas como simuladas.
- **Gráficos del Resumen:** focos y huevos de las últimas 12 semanas, alertas por severidad (todo el historial) y los 8 barrios con más focos. SVG propio, sin librería; cada uno con descripción y «Ver como tabla».
- **Ajustes** (menú de usuario): apariencia, mapa (estilo, cantón y capas al abrir, unidades), alertas (sonido y severidades del contador), perfil de solo lectura, exportar e importar las preferencias en JSON (sin sesión ni token) y privacidad. Se guardan en `localStorage` del navegador; el token nunca.

- **Operación por semana:** ovitrampas con huevos por zona (el índice IPO), cobertura de ovitrampas y ciudadanos que reportan. Cada bloque elige entre la semana actual y las 4 anteriores; una semana sin datos lo dice y ofrece la anterior, sin cambiarla sola.

## Pronóstico

Línea de tiempo semanal por provincia (El Oro al entrar): casos confirmados, preliminares con marcador hueco y punteado, pronóstico de 4 semanas con intervalo del 80 %, lluvia y ONI, además de riesgo, tendencia, error por horizonte y la «Situación actual» del país. El Niño se presenta como contexto. Los componentes de `features/pronostico/vista/` no usan sesión ni servicios, para reutilizarlos en una vista pública (propuesta en [PROPUESTAS.md](../docs/fase5/PROPUESTAS.md)).

## Ovitrampas

- Tabla con filtros por código, estado, lote de QR y técnico que la instaló, y totales por estado. Bajo la fecha de instalación sale quién la hizo.
- **Generar etiquetas QR:** de 1 a 100, con nota; descarga el PDF (12 por hoja). Se pide con el token en la cabecera, nunca en la URL.
- **Ficha:** estado, zona, coordenadas, quién la instaló, sus 6 fotos más recientes, historial de instalación y reubicaciones, «Reimprimir QR», «Ver en el mapa» y «Retirar ovitrampa» (final, con confirmación). El panel no instala ni mueve: eso se hace en el sitio con la app.

## Técnicos

Cada técnico con sus parroquias y cuántas ovitrampas instaló; ese número lleva a Ovitrampas filtrada por esa persona. Al tocar una fila se marcan sus parroquias, agrupadas por cantón. La app le enseña primero esas, pero puede ver y visitar las demás.

## Reportes

Los criaderos que avisa la ciudadanía, **solo para consultar** (se revisan en la app): fecha, tipo, cantón, estado y motivo, sin autor ni ubicación. La fila dice «Con foto»; la foto se pide al abrir el reporte, porque cada vista queda registrada. Filtra por estado y por el cantón o parroquia de la barra, y «Ver más» trae la página siguiente. Los anulados se ven como «Anulado» y van aparte en los totales. Usa `GET /api/inspecciones/revision` y su `resumen`.

## Alertas

- Lista paginada con filtros. Severidad y zona se filtran en el servidor; **tipo y fechas, en el navegador, sobre las 1.000 más recientes** (la pantalla lo avisa).
- Detalle en panel lateral con el motivo de la regla y «Ver en el mapa».
- **Tiempo real:** SSE de `GET /api/notificaciones/stream` leído con `fetch`, porque `EventSource` no admite la cabecera `Authorization`; el token nunca va en la URL. Reconecta con espera creciente (1 a 30 s) y `Last-Event-ID`, no repite alertas y se cierra al cerrar sesión, al vencer el token y al salir.
- El rótulo dice «En vivo», «Reconectando» o «Sin conexión», con una forma distinta para cada estado. El sonido exige activarlo en Ajustes y haber tocado la página.

## Inspecciones

- Tabla con filtros de tipo y fechas, paginada con `X-Total-Count`, siempre de la más reciente a la más antigua. «Solo con foto» deja las que la tienen. Detalle en panel lateral, con miniaturas que se amplían al tocarlas (`ui/fotos.ts`, la misma pieza en Reportes, donde la foto va a lo ancho del panel, y en Ovitrampas).
- **Exportar CSV** de lo filtrado (hasta 5.000), con «DATOS SIMULADOS», separador `;` y las celdas que empiezan por `=`, `+`, `-` o `@` neutralizadas. No incluye al técnico.

## Mapa

Trabaja sobre la geobase simulada. El selector de cantón (arriba) abre en «El Oro (provincia)» y filtra mapa, indicadores, gráficos, ranking y cobertura; la participación es siempre provincial. A su lado, el de **parroquia** filtra Resumen, Mapa, Ovitrampas, Inspecciones y Alertas; las urbanas son una subdivisión de su cabecera y no se suman dos veces. Un cantón sin lecturas lo dice y conserva los controles. Solo Machala tiene capa de viviendas. Los [datos de demostración](../docs/DATOS-DEMO.md) cubren los 14 cantones; la geobase sembrada por defecto, solo Machala.

- **Colorear por:** focos por km², huevos totales u ovitrampas con focos. El periodo de los filtros le afecta; el filtro de huevos y el de barrio, no.
- **Tres pasos:** provincia, cantón dividido en parroquias (en 3D) y calles, con «Ver calles» o un segundo toque. Detalle en [docs/MAPA.md](../docs/MAPA.md).
- **Símbolos:** en las calles, los focos son marcadores con la cifra de huevos dentro, con tamaño y color según la gravedad, siempre encima; las ovitrampas sin huevos o sin lectura son puntos pequeños. En la provincia, columnas sobre el relieve. Los cortes los entrega `GET /api/notificaciones/umbrales`. Las viviendas vienen apagadas y se dibujan desde zoom 16.
- **Filtros:** capas, barrio, rango de huevos y fechas; se aplican en el servidor.
- **Herramientas:** ficha del barrio (solo agregados), radio de intervención de 200 m con exportación CSV y ovitrampas cercanas. Cada una tiene también un camino desde listas y botones, sin usar el mapa.

**«Con focos» no es «positiva».** En las alertas, una ovitrampa positiva es una inspección con huevos; en el mapa, «ovitrampas con focos» cuenta las de la geobase simulada con al menos un foco en el periodo.

Mapa base, privacidad y exportación: [docs/MAPA.md](../docs/MAPA.md).

## Páginas públicas y errores

- **Privacidad, Eliminar cuenta y Sin acceso** se abren sin sesión y comparten la clase `lectura-publica` (`src/styles.scss`): marca arriba, una columna de lectura y el pie. El aviso (`features/privacidad/privacidad.textos.ts`) es idéntico al de la app: `test/privacidad.test.mjs` falla si se diferencian. Su base está en [docs/PRIVACIDAD.md](../docs/PRIVACIDAD.md).
- **Avisos y errores:** la clase `.aviso` (superficie neutra, icono fino y filo rojo solo si hay un problema) y `ui/estado-error.ts`, con un solo «Reintentar». Es el mismo lenguaje que el de la app.

### Instalar la app

El botón «Instalar la app» de la cabecera pública reconoce el dispositivo (`core/dispositivo.ts`; un «Macintosh» con pantalla táctil es un iPad): en Android descarga `apkUrl`, en iPhone y iPad abre `appUrl/instalar` con los pasos, y en computadora muestra un QR hacia `/instalar`, que da a cada celular lo suyo. Sin `apkUrl`, Android recibe la app web; sin ninguna de las dos direcciones, no hay botón.

## Sesión y roles

- Entran SUPERVISOR y ADMIN; TECNICO y CIUDADANO ven «Sin acceso» y su token se descarta; a una cuenta de ciudadanía le explica que se usa en la app, con un botón a la vista pública (el rol solo se recuerda en memoria). El backend aplica las mismas reglas (403).
- **Sesión:** el token y la hora de la última actividad quedan en `sessionStorage` (`aedex-sesion`), nunca en `localStorage`. Recargar conserva la sesión y la pantalla; cerrar la pestaña la termina. Avisa 2 minutos antes de vencer el token (60 min).
- **Google:** el botón sale solo si auth-service tiene `GOOGLE_CLIENT_ID`; hasta entonces no se descarga nada de Google. El panel nunca crea cuentas: la primera vez pide la contraseña de AEDEX para unirlas. En desarrollo, el origen debe estar autorizado en Google Cloud.
- **Verificación en dos pasos** (SUPERVISOR y ADMIN): se activa en Ajustes; al entrar, con contraseña o Google, pide el código o, si el rol la exige, la activa allí mismo. En **Usuarios**, «Dos pasos» la restablece a otra persona y cierra sus sesiones. El token solo se guarda cuando el ingreso termina.
- **Inactividad:** se cierra a los 15 minutos, con aviso en el último. Recargar no cuenta como actividad ni alarga la cuenta; mover el ratón sí (como mucho un registro por segundo; el puntero quieto no cuenta). «Cerrar sesión» cierra también las pestañas duplicadas.
- **Corte de sesión:** si administración desactiva a alguien o le cambia el rol, su siguiente petición recibe un 401 con `codigo: "CUENTA_CAMBIADA"` y el login dice «Tu cuenta cambió. Entra de nuevo». Un 401 tardío del token anterior no cierra la sesión nueva.
- **Usuarios** (solo ADMIN): lista con búsqueda por nombre o correo y filtros de cuentas, rol y estado; crear, activar, desactivar y cambiar el rol. Desactivar y cambiar el rol piden confirmación. La fila propia no tiene acciones. Una cuenta de ciudadanía puede pasar a técnico o supervisión, y volver si entra solo con Google; al elegir técnico se marcan ahí mismo sus parroquias. La persona sale de su sesión y entra de nuevo. auth-service impone las mismas reglas. Si Redis no responde, avisa de que la sesión abierta puede seguir hasta 60 minutos y deja reintentar.
- **Nombres en el historial:** la ficha de una ovitrampa pide solo id y nombre (`/api/auth/users/nombres`), nunca correos. Si no llegan, muestra «Usuario N».
- **Riesgo:** un script inyectado (XSS) podría leer el token de `sessionStorage`. Lo frenan la CSP de `nginx.conf.template` (`script-src` y `connect-src` solo admiten `'self'` y las direcciones de inicio de sesión de `accounts.google.com/gsi/`) y no usar `innerHTML` ni `bypassSecurityTrust*`: no añadirlos. La CSP no cubre una dependencia de npm comprometida ni `ng serve`, que no la lleva.

## Configuración

`public/config.json` (desarrollo; `tiles` es opcional y por defecto usa Stadia) o variables del contenedor (`TILES_URL_CLARO`, `TILES_URL_OSCURO`, `TILES_ORIGIN`, `TILES_ATRIBUCION`, `APP_URL` y `APK_URL` para los enlaces de la vista pública, `GATEWAY_HOST`). Sin claves en estos archivos. Los cantones del mapa están en `src/app/core/cantones.ts`.

## Límites conocidos

- Detrás de nginx todos los navegadores comparten el límite de peticiones del gateway.
- En desarrollo, la primera vez que se abre el mapa Vite puede recargar la página.
- En desarrollo, al guardar cambios del mapa la recarga en caliente lo deja en blanco hasta recargar la página.
- Sin red, el flujo puede tardar hasta un minuto en darse por caído; el rótulo de Alertas usa además el aviso del navegador.
- El filtro por tipo y fechas de Alertas no ve más allá de las 1.000 más recientes.
- La API entrega 100 alertas por consulta: el Resumen no contaría las anteriores a las 100 más recientes de cada severidad.
- El relieve de la entrada y del mapa es un recorte fijo (`public/relieve/`); se rehace con [scripts/relieve](../scripts/relieve/README.md).
- Los esteros dentro del límite oficial se ven como territorio en el relieve (motivo en [docs/MAPA.md](../docs/MAPA.md)).
