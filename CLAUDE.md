# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Estado del repositorio

Proyecto académico (Programación Móvil + Bases de datos no estructuradas): vigilancia del dengue con NFC, IA y microservicios. Hechos: docker-compose (MongoDB rs0, Redis, PostgreSQL + PostGIS), `services/auth-service` (Fase 1), `services/tag-service` (Fase 2, paso 1) y `services/inspection-service`. La app móvil y los demás servicios no existen todavía; ver [docs/PROGRESO.md](docs/PROGRESO.md).

[docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) es la fuente de las decisiones (parte del PDF que está en `docs/`; donde difieran, manda el Markdown). No cambiar decisiones de diseño sin que el usuario lo pida. Allí están los esquemas, índices, pipelines, claves de Redis y el orden de construcción por fases; consultarlo antes de implementar algo.

En la materia de bases de datos no estructuradas, MongoDB y Redis son el núcleo de los datos y cada característica NoSQL debe dejar una evidencia entregable (sección 7).

## Comandos

PowerShell, desde la raíz. El host no tiene JDK 21 ni Maven, y Node se usa solo dentro de Docker: compilar y probar en contenedores. No hay linter configurado.

```powershell
docker compose up -d --build            # levantar todo (requiere .env)
docker compose logs -f auth-service
# pruebas de auth-service; una sola: añadir -Dtest=Clase o -Dtest=Clase#metodo
docker run --rm -v "${PWD}/services/auth-service:/app" -v vectortrack-m2:/root/.m2 -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app maven:3.9-eclipse-temurin-21 mvn -B test
# pruebas de tag-service; una sola: cambiar npm test por npx jest <archivo> o npx jest -t "nombre"
docker run --rm -v "${PWD}/services/tag-service:/app" -v vectortrack-tag-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
# pruebas de inspection-service (igual que tag-service, con su propio volumen de node_modules)
docker run --rm -v "${PWD}/services/inspection-service:/app" -v vectortrack-inspection-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
# recorrido de punta a punta con datos de demostración
powershell -ExecutionPolicy Bypass -File scripts/demo-inspeccion.ps1
```

Puertos en el host (5432 y 27017 ya están ocupados por instalaciones locales): auth 8081, tag 8082, inspection 8083, PostgreSQL 5433, Redis 6380, Mongo 27018-27020. Cada servicio con PostgreSQL tiene su propia base y usuario: se añaden en `infra/postgres/init-dbs.sh`, que el contenedor `postgres-init` ejecuta en cada `up` (idempotente, sin imprimir contraseñas) y que también instala PostGIS donde haga falta.

Para probar un arranque desde cero sin tocar los volúmenes reales: usar otro proyecto (`docker compose -p vt-test ...` y luego `down -v`) con un override que quite `container_name` y `ports` (`!reset`), porque los nombres y puertos fijos chocan con el stack real.

## Arquitectura

App móvil (Ionic + Angular + Capacitor) y panel web (Angular + Leaflet) → API Gateway (JWT, rutas, límites; HTTPS + WebSocket) → servicios:

| Servicio | Stack | Datos |
|---|---|---|
| auth-service | Java 21, Spring Boot | PostgreSQL, sesiones en Redis |
| tag-service | Node.js, NestJS | PostgreSQL + PostGIS |
| inspection-service | Node.js, NestJS | MongoDB + GridFS |
| epi-service | Java 21, Spring Boot | MongoDB |
| ml-service | Python, FastAPI | MongoDB, archivos joblib |
| notification-service | Node.js, NestJS | Redis |

Bases: MongoDB (replica set), Redis (Streams, caché, geo) y PostgreSQL + PostGIS.

Reglas que atraviesan todos los servicios:

- Cada servicio es dueño de sus datos: ninguno lee la base de otro; usa su API o sus eventos. Se comunican por eventos en Redis Streams; REST (OpenAPI) solo si hace falta respuesta inmediata.
- Los eventos asíncronos (`inspection.created`, `tag.registered`, `zona.updated`, `forecast.updated`, `alert.raised`) van por Redis Streams con consumer groups; el tiempo real hacia el panel, por Redis Pub/Sub + WebSocket.
- PostgreSQL guarda los maestros (usuarios, zonas, objetos de campo, etiquetas). `inspection-service` solo guarda `inspecciones` (con fotos en GridFS) y `trampas`, copia de lectura en GeoJSON alimentada por `tag.registered` (guarda `tipo`: `OVITRAMPA`, `PUNTO_CRITICO` o `VIVIENDA`; `estado`; y `zona_id`). La zona de cada inspección se toma de la trampa; no tiene copia de `zonas` ni consume `zona.updated`.
- `epi-service` es dueño de `conteos_huevos`, `casos_semanales`, `clima_semanal` y su propia copia de `zonas`, alimentadas por eventos (`inspection.created`, `zona.updated`); sus indicadores salen de `conteos_huevos`, no de `inspecciones`. `ml-service` es dueño de `predicciones`.
- Cada objeto de campo es un UUID; NFC, QR y selección manual son solo canales para leerlo. El backend valida firma HMAC, geocerca (unos 30 m) y marca de tiempo.
- La app móvil registra inspecciones sin señal y sincroniza después.
- MongoDB corre como replica set de 3 nodos (`rs0`); los change streams lo requieren. Sharding y transacciones solo se explican en el informe, no se implementan.
- Los datos de inspección simulados se declaran como tales.

## Reglas de trabajo

- Una tarea por sesión; no tocar servicios que no se mencionen.
- Todo corre con docker-compose y solo con herramientas gratuitas.
- Cada servicio lleva Dockerfile, README breve y pruebas básicas.
- Cada cambio termina explicando cómo probarlo.

## Configuración

Claves y secretos solo en variables de entorno (`.env`, ignorado por git). Mantener `.env.example` actualizado con cada variable nueva.
