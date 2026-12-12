# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Estado del repositorio

Proyecto académico (Programación Móvil + Bases de datos no estructuradas): vigilancia del dengue con NFC, IA y microservicios. Por ahora solo hay documentación: no existen código, servicios ni comandos de build, lint o pruebas. Cuando se creen, añadir aquí los comandos reales, incluido cómo correr una sola prueba.

[docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) es la fuente de las decisiones (transcripción fiel del PDF que está en `docs/`). No cambiar decisiones de diseño sin que el usuario lo pida. Allí están los esquemas, índices, pipelines, claves de Redis y el orden de construcción por fases; consultarlo antes de implementar algo.

En la materia de bases de datos no estructuradas, MongoDB y Redis son el núcleo de los datos y cada característica NoSQL debe dejar una evidencia entregable (sección 7).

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
- Los eventos asíncronos (`inspection.created`, `tag.registered`, `forecast.updated`, `alert.raised`) van por Redis Streams con consumer groups; el tiempo real hacia el panel, por Redis Pub/Sub + WebSocket.
- PostgreSQL guarda los maestros (usuarios, zonas, objetos de campo, etiquetas). `inspection-service` mantiene en MongoDB una copia de lectura (`trampas`, `zonas`, GeoJSON) a partir de `tag.registered`.
- Cada objeto de campo es un UUID; NFC, QR y selección manual son solo canales para leerlo. El backend valida firma HMAC, geocerca (unos 30 m) y marca de tiempo.
- La app móvil registra inspecciones sin señal y sincroniza después.
- MongoDB corre como replica set de 3 nodos (`rs0`); los change streams lo requieren. Sharding y transacciones solo se explican en el informe, no se implementan.
- Los datos de inspección simulados se declaran como tales.

## Reglas de trabajo

- Una tarea por sesión; no tocar servicios que no se mencionen.
- Todo corre con docker-compose y solo con herramientas gratuitas.
- Cada servicio lleva Dockerfile, README breve y pruebas básicas.
- Cada cambio termina explicando cómo probarlo.

## Puntos abiertos del documento

Confirmar con el usuario antes de implementarlos:

- El pipeline "Indicadores semanales por zona" usa `db.inspecciones` y `zonas` (de `inspection-service`), pero la sección 4 dice que `epi-service` agrega sobre su propia colección de conteos.
- `$near` sobre `trampas.ubicacion` requiere un índice `2dsphere` que la lista de índices no incluye.

## Configuración

Claves y secretos solo en variables de entorno (`.env`, ignorado por git). Mantener `.env.example` actualizado con cada variable nueva (hoy está vacío).
