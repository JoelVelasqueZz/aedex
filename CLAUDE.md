# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Estado del repositorio

AEDEX (antes «VectorTrack El Oro»; los nombres técnicos conservan `vectortrack`). Lema: «Vigilancia del dengue en El Oro».

Proyecto académico (Programación Móvil + Bases de datos no estructuradas): vigilancia del dengue con NFC, IA y microservicios. Hechos: docker-compose (MongoDB rs0, Redis, PostgreSQL + PostGIS), `servicios/ms1-auth` (Fase 1), `servicios/ms2-etiquetas` (Fase 2, paso 1), `servicios/ms3-inspecciones`, `servicios/ms4-notificaciones`, `servicios/ms6-datos` (Fase 5: datos reales, en Go), el gateway `servicios/ms0-gateway`, el panel web `web` y la app de campo `movil` (Fase 3; NFC solo tiene la interfaz; el APK de depuración se compila y se instala en un teléfono Android por USB, ver `movil/README.md` y `docs/PRUEBA-MOVIL.md`). El pronóstico es `servicios/ms7-ml` (`ml-service`, Python). Los indicadores de ovitrampas son `servicios/ms5-epi` (`epi-service`, Java); ver [docs/PROGRESO.md](docs/PROGRESO.md).

[docs/ESTRUCTURA.md](docs/ESTRUCTURA.md) explica cómo se ordenan carpetas y paquetes y qué no se renombra.

[docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) es la fuente de las decisiones (parte del PDF que está en `docs/`; donde difieran, manda el Markdown). No cambiar decisiones de diseño sin que el usuario lo pida. Allí están los esquemas, índices, pipelines, claves de Redis y el orden de construcción por fases; consultarlo antes de implementar algo.

En la materia de bases de datos no estructuradas, MongoDB y Redis son el núcleo de los datos y cada característica NoSQL debe dejar una evidencia entregable (sección 7).

## Comandos

PowerShell, desde la raíz. El host no tiene JDK 21 ni Maven: compilar y probar en contenedores. El Node del equipo (22) sirve para correr la app (`ionic serve`), pero la CLI de Capacitor 9 exige Node 24. No hay linter configurado.

```powershell
docker compose up -d --build            # levantar todo (requiere .env)
docker compose logs -f auth-service
# pruebas de auth-service; una sola: añadir -Dtest=Clase o -Dtest=Clase#metodo
docker run --rm -v "${PWD}/servicios/ms1-auth:/app" -v vectortrack-m2:/root/.m2 -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app maven:3.9-eclipse-temurin-21 mvn -B test
# pruebas de tag-service; una sola: cambiar npm test por npx jest <archivo> o npx jest -t "nombre"
docker run --rm -v "${PWD}/servicios/ms2-etiquetas:/app" -v vectortrack-tag-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
# pruebas de inspection-service (igual que tag-service, con su propio volumen de node_modules)
docker run --rm -v "${PWD}/servicios/ms3-inspecciones:/app" -v vectortrack-inspection-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
# pruebas de epi-service: el comando de auth-service con servicios/ms5-epi
# pruebas de datos-service (Go); una sola: añadir -run Nombre ./internal/<paquete>
docker run --rm -v "${PWD}/servicios/ms6-datos:/app" -v vectortrack-go-mod:/go/pkg/mod -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app golang:1.26-alpine sh -c "go vet ./... && go test ./..."
# pruebas de ml-service (Python)
docker run --rm -v "${PWD}/servicios/ms7-ml:/app" -v vectortrack-ml-pip:/root/.cache/pip -w /app python:3.12-slim sh -c "pip install -q -r requirements-dev.txt && python -m pytest -q -p no:cacheprovider"
# cargar o actualizar los datos reales (la primera vez, unos 10 minutos)
docker compose exec datos-service datos-service ingest todas
# app móvil: pruebas (Vitest y node:test del proxy) y compilación; una sola de Angular: npx ng test --no-watch --include <spec>
docker run --rm -v "${PWD}/movil:/app" -v vectortrack-mobile-node-modules:/app/node_modules -w /app node:24-alpine sh -c "npm ci && npm test && npx ng build"
# app móvil en el navegador (http://localhost:8100), con el Node del equipo
cd movil; npm install; npx ionic serve
# copiar la web al proyecto Android para probar por cable (desde la raíz). build:usb → gateway local, y el APK
# se compila con -PaedexUsb; `npm run build` apunta a producción (https://aedex.app)
docker run --rm -v "${PWD}/movil:/app" -v vectortrack-mobile-node-modules:/app/node_modules -w /app node:24-alpine sh -c "npm ci && npm run build:usb && npx cap sync android"
# panel web: desarrollo (http://127.0.0.1:4200, con el Node del equipo; requiere el stack levantado)
cd web; npm install; npm start
# panel web: pruebas (node:test de diseño y proxy, y Angular) y compilación; una sola de Angular: npx ng test --no-watch --include <spec>
cd web; npm test; npx ng build
# panel web en nginx (http://127.0.0.1:8088)
docker compose up -d --build panel-web
# app de campo publicada en el navegador, con service worker (http://localhost:8089)
docker compose up -d --build app-web
# sembrar la geobase simulada (base vectortrack_geolab; idempotente)
docker compose exec inspection-service node dist/geolab/sembrar.js
# recorrido de punta a punta con datos de demostración
powershell -ExecutionPolicy Bypass -File scripts/demo-inspeccion.ps1
# datos simulados de los 14 cantones (sembrar, resembrar, simular, verificar, estado, borrar); pide SI antes de borrar.
# -FechaFin AAAA-MM-DD: último día de los datos (una fecha futura solo se puede simular)
powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 resembrar
```

Puertos en el host (5432 y 27017 ya están ocupados por instalaciones locales): gateway 8080, auth 8081, tag 8082, inspection 8083, notification 8084, epi 8085, datos 8086, ml 8087, panel web 8088 (4200 en desarrollo), app en desarrollo 8100, app web 8089, PostgreSQL 5433, Redis 6380, Mongo 27018-27020. Cada servicio con PostgreSQL tiene su propia base y usuario: se añaden en `infra/postgres/init-dbs.sh`, que el contenedor `postgres-init` ejecuta en cada `up` (idempotente, sin imprimir contraseñas) y que también instala PostGIS donde haga falta.

Para probar un arranque desde cero sin tocar los volúmenes reales: usar otro proyecto (`docker compose -p vt-test ...` y luego `down -v`) con un override que quite `container_name` y `ports` (`!reset`), porque los nombres y puertos fijos chocan con el stack real.

## Arquitectura

App móvil (Ionic + Angular + Capacitor) y panel web (Angular + Leaflet) → API Gateway (JWT, rutas, límites; HTTPS + WebSocket) → servicios:

| Servicio | Stack | Datos |
|---|---|---|
| auth-service | Java 21, Spring Boot | PostgreSQL; corte de sesiones y `nonce` de Google en Redis |
| tag-service | Node.js, NestJS | PostgreSQL + PostGIS |
| inspection-service | Node.js, NestJS | MongoDB + GridFS |
| datos-service | Go | MongoDB (`vectortrack_datos`) |
| epi-service | Java 21, Spring Boot | MongoDB |
| ml-service | Python, FastAPI | MongoDB, archivos joblib |
| notification-service | Node.js, NestJS | Redis |

Bases: MongoDB (replica set), Redis (Streams, caché, geo) y PostgreSQL + PostGIS.

Reglas que atraviesan todos los servicios:

- Cada servicio es dueño de sus datos: ninguno lee la base de otro; usa su API o sus eventos. Se comunican por eventos en Redis Streams; REST (OpenAPI) solo si hace falta respuesta inmediata.
- Los eventos asíncronos (`inspection.created`, `tag.registered`, `zona.updated`, `forecast.updated`, `alert.raised`) van por Redis Streams con consumer groups; el tiempo real hacia el panel, por Redis Pub/Sub + WebSocket.
- PostgreSQL guarda los maestros (usuarios, zonas, objetos de campo, etiquetas). `inspection-service` guarda `inspecciones` (con fotos en GridFS), `asignaciones` (parroquias de cada técnico: ordena lo que ve en la app, no es un permiso) y `trampas`, copia de lectura en GeoJSON alimentada por `tag.registered` (guarda `nombre`; `tipo`: `OVITRAMPA`, `PUNTO_CRITICO` o `VIVIENDA`; `estado`; y `zona_id`). También guarda `parroquias` (64 límites oficiales, los únicos que suman) y `parroquias_urbanas` (subdivisión opcional de la cabecera, capa de la Prefectura de El Oro, LOTAIP 2023; se quita con `PARROQUIAS_URBANAS=no`); la parroquia de una inspección es la de su trampa. `zona.parroquia` guarda, por historia, el nombre del **cantón**. La zona de cada inspección se toma de la trampa; no tiene copia de `zonas` ni consume `zona.updated`. Sus estructuras de Redis (cobertura y ciudadanos únicos) y el ranking de `epi-service` son derivados y se reconstruyen desde MongoDB (ARQUITECTURA.md, sección 6).
- `inspection-service` también es dueño de `vectortrack_geolab`, una base aparte con datos geográficos **simulados** (barrios, viviendas, ovitrampas, focos, intervenciones) para la evidencia de consultas 2dsphere; no alimenta la operación.
- `datos-service` es dueño de `casos_semanales`, `clima_semanal` y `enos_mensual` (base `vectortrack_datos`): solo agregados reales y públicos, con su fuente y licencia ([docs/fase5/FUENTES.md](docs/fase5/FUENTES.md)); publica `datos.updated`.
- `epi-service` es dueño de `conteos_huevos` y su propia copia de `zonas`, alimentadas por eventos (`inspection.created`, `zona.updated`); sus indicadores salen de `conteos_huevos`, no de `inspecciones`. `ml-service` es dueño de `predicciones` y lee las series solo por la API de `datos-service`.
- Entrar con Google es opcional (`GOOGLE_CLIENT_ID`; vacío, sin botón). El servidor verifica el token; solo crea `CIUDADANO` y nunca cambia roles (los cambia un ADMIN en Usuarios). Un correo que ya tiene cuenta se une confirmando su contraseña.
- El aviso de privacidad (`privacidad.textos.ts`) es idéntico en `web` y `movil`, y su base técnica está en [docs/PRIVACIDAD.md](docs/PRIVACIDAD.md): si cambia lo que se guarda o cuánto tiempo, cambiar los tres.
- Cada objeto de campo es un UUID; NFC, QR y selección manual son solo canales para leerlo. El backend valida firma HMAC, geocerca (unos 30 m) y marca de tiempo.
- La app móvil registra inspecciones sin señal y sincroniza después.
- MongoDB corre como replica set de 3 nodos (`rs0`); los change streams lo requieren. Sharding y transacciones solo se explican en el informe, no se implementan.
- Los datos de inspección simulados se declaran como tales. Los de demostración ([docs/DATOS-DEMO.md](docs/DATOS-DEMO.md)) llevan además `lote: 'datos-demo'` y se borran solo por ese lote.

## App móvil

`movil` (Ionic 9 + Angular 22 standalone y zoneless + Capacitor 9) se compila a la APK y, aparte (`build:web`), a la app web instalable del servicio `app-web` (`app.aedex.app`, para iPhone); detalle en su [README](movil/README.md).

- El despliegue (compose de producción, Caddy, scripts) está en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).
- En el navegador las rutas `/api/*` son relativas y las resuelve `proxy.conf.js` (auth-service no tiene CORS); en Android van a URL absolutas con `CapacitorHttp`. El proxy **no reenvía cookies**: `localhost` las comparte entre puertos y Tomcat rechaza con 400 las cabeceras de más de 8 KB.
- El marco de teléfono del final de `src/global.scss` es solo para navegadores de escritorio (`html.plt-desktop`). Con él, los desplegables van como `action-sheet`: un `popover` sale descolocado.
- Limitaciones conocidas: en [docs/PROGRESO.md](docs/PROGRESO.md).

## Panel web

`web` (Angular 22 standalone y zoneless + Leaflet), para supervisión y administración; habla solo con el gateway. Detalle en su [README](web/README.md) y criterios visuales en [docs/DISENO.md](docs/DISENO.md).

- Sin sesión, `/` es la vista pública (`features/publico`, datos de `/api/publico/*`: solo niveles, mínimo de 5 ovitrampas por parroquia); con sesión, `/` es el Resumen.
- Pantallas: entrada, Resumen (indicadores semanales y gráficos), Mapa (geobase simulada, ver [docs/MAPA.md](docs/MAPA.md)), Inspecciones (filtros y CSV), Pronóstico (línea de tiempo y situación actual), Alertas (en vivo), Ovitrampas, Técnicos (sus parroquias), Reportes, Ajustes y Usuarios (solo ADMIN).
- En desarrollo llama a `/api` en su propio origen y `ng serve` lo reenvía al gateway con `proxy.conf.js` (sin cookies; otro destino con la variable `API_GATEWAY`). En 8088 reenvía nginx.
- El token vive en `sessionStorage` (nunca en `localStorage`) junto con la hora de la última actividad: recargar conserva la sesión, pero no alarga los 15 minutos de inactividad. Las alertas en vivo son SSE leídas con `fetch` (`EventSource` no admite `Authorization`); el token nunca va en la URL.

## Hooks de git

Una vez por clon: `git config core.hooksPath .githooks`. `.githooks/commit-msg` quita de los mensajes de commit las líneas de coautoría de Claude y «Generated with Claude».

## Reglas de trabajo

- Una tarea por sesión; no tocar servicios que no se mencionen.
- Todo corre con docker-compose y solo con herramientas gratuitas.
- Cada servicio lleva Dockerfile, README breve y pruebas básicas.
- Cada cambio termina explicando cómo probarlo.
- Nunca añadas Co-Authored-By ni menciones a Claude en mensajes de commit o PR; el autor es solo el usuario.

## Configuración

Claves y secretos solo en variables de entorno (`.env`, ignorado por git). Mantener `.env.example` actualizado con cada variable nueva.
