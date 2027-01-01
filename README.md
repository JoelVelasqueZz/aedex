# AEDEX El Oro

AEDEX junta los reportes de la ciudadanía y el trabajo de campo con los datos públicos de dengue, para saber dónde se acumula agua donde cría el mosquito en la provincia de El Oro (Ecuador) y qué se espera en las próximas semanas.

[Demo](#demo-en-línea) · [Instalar](#instalar-la-app) · [Capturas](#capturas) · [Arquitectura](#arquitectura) · [Decisiones técnicas](#decisiones-técnicas) · [Ejecutarlo](#cómo-ejecutarlo-en-local) · [Real y simulado](#qué-es-real-qué-es-simulado-y-qué-falta)

**In English:** AEDEX is a university project for dengue surveillance in El Oro, Ecuador. Residents report standing water with a photo, field technicians record visits to mosquito egg traps even without signal, and supervisors follow both on a web dashboard that also shows a weekly case forecast. It runs on eight services in TypeScript, Java, Go and Python, with MongoDB, Redis and PostgreSQL/PostGIS.

If you only have a few minutes, start with the [technical decisions](#decisiones-técnicas): each one links to the code. Traps, visits, reports and demo accounts are simulated. Dengue cases, climate and ENSO data are real and public, and the forecast uses only those. The [live demo](https://aedex.app) may be offline. The interface and the documentation are in Spanish.

![Recorrido en ocho pasos por la app ciudadana, el panel y la app del técnico: una persona reporta una llanta con agua, el reporte aparece en el panel y supervisión lo pasa a revisión en la app. Aparte, un técnico lee el QR de una ovitrampa, registra la visita sin señal, la envía cuando vuelve la conexión y el mapa muestra la lectura. Al final se ve el pronóstico de casos.](docs/img/demo.gif)

Datos simulados; GPS y cámara emulados. El reporte y la visita de este recorrido son independientes.

Antes se llamaba VectorTrack El Oro; los nombres técnicos (carpetas, contenedores, bases de datos y paquetes) siguen usando `vectortrack`.

## Demo en línea

[aedex.app](https://aedex.app)

Es un servidor de un proyecto académico y **puede estar apagado**. La portada se ve sin cuenta.

## Instalar la app

- **Android (8 o posterior):** descarga el APK de [Releases](https://github.com/JoelVelasqueZz/aedex/releases/latest), ábrelo y permite instalar desde esa fuente.
- **iPhone:** abre [app.aedex.app](https://app.aedex.app) en Safari y, en **Compartir**, toca **Añadir a pantalla de inicio**. Todavía no se ha probado en un iPhone real.

La app necesita el servidor de la demostración encendido: si está apagado, no se puede entrar. Para usarla con tu propio servidor, mira [cómo montar tu instancia](docs/DESPLIEGUE.md#montar-tu-propia-instancia).

## Capturas

Tomadas en una instalación local con datos de demostración. Ovitrampas, visitas, reportes y personas son **simulados**; las series de casos de dengue son públicas y reales.

### Panel web

| Resumen semanal | Mapa de ovitrampas |
|---|---|
| ![Resumen con los focos de la semana y el mapa de la provincia](docs/img/panel-resumen.jpg) | ![Mapa en relieve con las ovitrampas y sus lecturas](docs/img/panel-mapa.jpg) |

| Pronóstico | Reporte ciudadano con su foto |
|---|---|
| ![Casos reales y estimados por semana en El Oro](docs/img/panel-pronostico.jpg) | ![Detalle de un reporte simulado de una llanta con agua](docs/img/panel-reporte-foto.jpg) |

El reporte de la última captura es simulado y su foto está generada con IA.

### App

| Inicio de la ciudadanía | Reportar un criadero | «Hoy» del personal técnico |
|:---:|:---:|:---:|
| <img src="docs/img/app-inicio.jpg" width="250" alt="Nivel de dengue en El Oro y botón para reportar"> | <img src="docs/img/app-reportar.jpg" width="250" alt="Primer paso del reporte: qué tiene agua acumulada"> | <img src="docs/img/app-hoy.jpg" width="250" alt="Ovitrampa que lleva más tiempo sin revisar y las siguientes"> |

## Qué hace cada rol

| Rol | Dónde | Qué hace |
|---|---|---|
| Visitante | Web, sin cuenta | Ve la situación del dengue en la provincia: niveles y tendencia, sin datos de personas. |
| Ciudadanía | App | Ve el nivel de dengue y consejos de prevención, reporta criaderos con foto y ubicación (también sin señal) y sigue, corrige o anula sus reportes. |
| Técnico | App | Ve qué ovitrampas revisar, las instala y las lee escaneando su QR, registra la visita sin señal y sincroniza después. |
| Supervisión | Panel y app | Sigue indicadores, mapa, pronóstico y alertas en vivo; asigna parroquias a cada técnico; revisa los reportes en la app; exporta inspecciones a CSV. |
| Administración | Panel y app | Lo de supervisión, más la gestión de usuarios y roles. |

Entrar con Google es opcional. Supervisión y administración pueden activar la verificación en dos pasos.

## Arquitectura

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/arquitectura-oscuro.png">
  <img alt="Producción: la app Android, la app web y el panel entran por HTTPS a Caddy, en una VM de Azure con Docker Compose. Caddy sirve el panel y la app con nginx y envía /api al gateway, que reparte entre siete servicios con PostgreSQL, MongoDB y Redis." src="docs/img/arquitectura.png">
</picture>

<details>
<summary>El mismo sistema en local, con Docker Compose</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/arquitectura-local-oscuro.png">
  <img alt="Local: la app web (8089) y el panel (8088) los sirve nginx, que reenvía /api al gateway (8080); la app Android llega al gateway por cable USB. Todo corre con Docker Compose en la PC." src="docs/img/arquitectura-local.png">
</picture>

</details>

Cada servicio es dueño de sus datos: ninguno lee la base de otro. Se comunican por eventos en Redis Streams y, cuando hace falta una respuesta inmediata, por REST.

| Servicio | Carpeta | Tecnología | Datos |
|---|---|---|---|
| api-gateway | [ms0-gateway](servicios/ms0-gateway/README.md) | Node.js, NestJS | Redis |
| auth-service | [ms1-auth](servicios/ms1-auth/README.md) | Java 21, Spring Boot | PostgreSQL, Redis |
| tag-service | [ms2-etiquetas](servicios/ms2-etiquetas/README.md) | Node.js, NestJS | PostgreSQL + PostGIS, Redis |
| inspection-service | [ms3-inspecciones](servicios/ms3-inspecciones/README.md) | Node.js, NestJS | MongoDB + GridFS, Redis |
| notification-service | [ms4-notificaciones](servicios/ms4-notificaciones/README.md) | Node.js, NestJS | MongoDB, Redis |
| epi-service | [ms5-epi](servicios/ms5-epi/README.md) | Java 21, Spring Boot | MongoDB, Redis |
| datos-service | [ms6-datos](servicios/ms6-datos/README.md) | Go | MongoDB, Redis |
| ml-service | [ms7-ml](servicios/ms7-ml/README.md) | Python, FastAPI, scikit-learn | MongoDB, Redis, modelos joblib |

El [panel web](web/README.md) y la [app](movil/README.md) tienen su propio README. Las decisiones de diseño están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Decisiones técnicas

- **Una visita guardada no se pierde si Redis se cae.** La inspección se guarda en MongoDB con `sincronizado: false`. Un change stream publica su evento y un barrido periódico recoge los que quedaron pendientes ([publicador.ts](servicios/ms3-inspecciones/src/eventos/publicador.ts)). El servicio de indicadores confirma cada evento después de aplicarlo y, si falla cinco veces, lo aparta en otra cola ([Consumidor.java](servicios/ms5-epi/src/main/java/ec/vectortrack/epi/eventos/Consumidor.java)).
- **Reenviar una visita no la duplica.** El id se crea en el teléfono ([inspeccion.page.ts](movil/src/app/inspeccion/inspeccion.page.ts)). Si la respuesta se pierde y la app vuelve a enviarla, el servidor reconoce el id y devuelve la que ya tenía ([inspecciones.service.ts](servicios/ms3-inspecciones/src/inspecciones/inspecciones.service.ts)).
- **El servidor comprueba la etiqueta y el sitio.** El QR lleva una firma HMAC ([firma.service.ts](servicios/ms2-etiquetas/src/etiquetas/firma.service.ts)) y MongoDB calcula con `$geoNear` si la visita se hizo como máximo a 30 m de la ovitrampa ([trampas.ts](servicios/ms3-inspecciones/src/trampas/trampas.ts)). Tiene un límite: si el técnico elige la ovitrampa en la lista no hay firma que comprobar, y la visita queda marcada como manual.
- **El pronóstico no usa datos simulados.** `ml-service` solo lee la API de datos públicos, y unas pruebas fallan si alguien le abre otro camino ([test_solo_datos_reales.py](servicios/ms7-ml/tests/test_solo_datos_reales.py)).
- **La vista pública no señala casas.** Muestra niveles en lugar de cifras, y una parroquia con menos de 5 ovitrampas leídas aparece igual que una sin lecturas ([niveles.ts](servicios/ms3-inspecciones/src/publico/niveles.ts)).
- **Cambiar un rol cierra las sesiones abiertas.** El gateway rechaza los tokens emitidos antes del cambio ([corte.ts](servicios/ms0-gateway/src/corte.ts)). Si Redis no responde los deja pasar hasta que venzan, una hora por defecto.

## Cómo ejecutarlo en local

Hace falta Docker Desktop. Los comandos son de PowerShell, desde la raíz del repositorio.

1. Copiar la plantilla de variables y cambiar las contraseñas y claves:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Construir y levantar todo:

   ```powershell
   docker compose up -d --build
   ```

3. Abrir el panel en `http://localhost:8088` y entrar con `ADMIN_EMAIL` y `ADMIN_PASSWORD` del `.env`. La app en el navegador está en `http://localhost:8089`.

4. Cargar los datos reales de dengue, clima y El Niño. La primera vez baja unos 130 MB y tarda unos 10 minutos. Conviene detener antes el pronóstico y arrancarlo al terminar:

   ```powershell
   docker compose stop ml-service
   ```

   ```powershell
   docker compose exec datos-service datos-service ingest todas
   ```

   ```powershell
   docker compose start ml-service
   ```

Los **datos de demostración** de las capturas necesitan además 22 fotos, que no están en el repositorio, y tres claves en `.env`. Los pasos están en [docs/DATOS-DEMO.md](docs/DATOS-DEMO.md).

Puertos, variables y pruebas: [docs/DESARROLLO.md](docs/DESARROLLO.md). Cómo compilar la app para Android: [movil/README.md](movil/README.md). Despliegue en un servidor: [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

## Qué es real, qué es simulado y qué falta

**Real**

- Casos de dengue (Ministerio de Salud Pública y OpenDengue), clima (Open-Meteo), índice de El Niño (NOAA) y población (INEC).
- El pronóstico semanal, calculado con esas series. Es una estimación académica, **no información oficial**: sus errores y límites están en la [ficha del modelo](servicios/ms7-ml/FICHA_MODELO.md).
- Límites de parroquias (CONALI y Prefectura de El Oro).

**Simulado**

- Ovitrampas, visitas, conteos de huevos, alertas, reportes ciudadanos y las cuentas de demostración.
- Las fotos de demostración, generadas con IA.
- La geobase de barrios y viviendas que se usa para las consultas geográficas.

**Qué falta**

- Leer etiquetas NFC: solo existe la interfaz; hoy se usa QR.
- Probar en un iPhone real y completar la lista de pruebas en Android ([docs/PRUEBA-MOVIL.md](docs/PRUEBA-MOVIL.md)).
- Avisos push, PIN o biometría y mapa sin conexión.
- Asignar reportes a técnicos y confirmar la visita en campo.
- Mediciones, observabilidad e integración continua.

El estado detallado está en [docs/PROGRESO.md](docs/PROGRESO.md) y los pendientes en [docs/BACKLOG.md](docs/BACKLOG.md).

## Mi rol y créditos

Proyecto académico de Programación Móvil y Bases de datos no estructuradas, hecho por **Joel Velásquez** ([@JoelVelasqueZz](https://github.com/JoelVelasqueZz)), que desarrolló la mayor parte, con la colaboración de [@IamCris0](https://github.com/IamCris0). Gracias por su aporte: el cierre de sesión por inactividad en el panel.

Se desarrolló con asistencia de Claude Code, y las fotos de demostración se generaron con IA.

## Licencia

El código propio está bajo la [licencia MIT](LICENSE). Los datos, mapas, límites, relieve, tipografías y bibliotecas de terceros conservan sus propias licencias, y algunos **no** se pueden reutilizar como MIT: ver [docs/ATRIBUCIONES.md](docs/ATRIBUCIONES.md).
