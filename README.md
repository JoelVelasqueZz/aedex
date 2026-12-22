# AEDEX

**Vigilancia del dengue en El Oro.** Antes se llamaba VectorTrack El Oro; los nombres técnicos (carpetas, servicios, contenedores, bases de datos, paquetes e identificador de la app) siguen usando `vectortrack`.

Vigilancia del dengue con NFC, IA y microservicios, con enfoque NoSQL (MongoDB y Redis como núcleo de los datos, PostgreSQL para los maestros relacionales). Proyecto académico.

## Estado

Hechos: bases de datos en docker-compose, [auth-service](servicios/ms1-auth/README.md), [tag-service](servicios/ms2-etiquetas/README.md), [inspection-service](servicios/ms3-inspecciones/README.md), [notification-service](servicios/ms4-notificaciones/README.md), [api-gateway](servicios/ms0-gateway/README.md), [epi-service](servicios/ms5-epi/README.md), `datos-service` (datos reales, en Go), `ml-service` (pronóstico), el [panel web](web/README.md) y la [app de campo](movil/README.md). La fase 5 (datos, pronóstico e indicadores) está en la rama `fase-5-ia`, todavía sin unir a `main`. Las ovitrampas se instalan escaneando su QR ([cómo funciona](docs/ARQUITECTURA.md#instalación-de-ovitrampas-por-qr)). Detalle en [docs/PROGRESO.md](docs/PROGRESO.md).

## Estructura

`servicios/` (un microservicio por carpeta, con el patrón `ms{N}-{tema}`), `web/` (panel web), `movil/` (app de campo), `infra/`, `scripts/` y `docs/`. El mapa de carpetas y los criterios de orden están en [docs/ESTRUCTURA.md](docs/ESTRUCTURA.md).

## Cómo levantarlo

Requiere Docker Desktop. Copiar `.env.example` a `.env`, cambiar las claves y ejecutar:

```powershell
docker compose up -d --build
```

| Servicio | Desde Windows |
|---|---|
| api-gateway (entrada única) | `http://localhost:8080` |
| auth-service | `http://localhost:8081` |
| tag-service | `http://localhost:8082` |
| inspection-service | `http://localhost:8083` |
| notification-service | `http://localhost:8084` |
| epi-service | `http://localhost:8085` |
| datos-service | `http://localhost:8086` |
| ml-service | `http://localhost:8087` |
| Panel web (nginx) | `http://localhost:8088` (en desarrollo, 4200) |
| App móvil (en desarrollo) | `http://localhost:8100` |
| PostgreSQL + PostGIS | `localhost:5433` |
| Redis | `localhost:6380` |
| MongoDB (replica set `rs0`) | `localhost:27018`, `27019`, `27020` |

Los puertos evitan chocar con un PostgreSQL (5432) o MongoDB (27017) instalados en el equipo, y solo escuchan en `127.0.0.1`. MongoDB no tiene autenticación en esta fase.

### Conectarse a MongoDB

- Desde un contenedor: `mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0`
- Desde Windows a un nodo: `mongodb://localhost:27018/?directConnection=true`
- Desde Windows al replica set completo: añadir `127.0.0.1 mongo1 mongo2 mongo3` al archivo `C:\Windows\System32\drivers\etc\hosts` (como administrador) y usar la misma URI que en un contenedor.

## Hooks de git

Una vez por clon:

```powershell
git config core.hooksPath .githooks
```

`.githooks/commit-msg` quita de los mensajes de commit las líneas de coautoría de Claude y «Generated with Claude». No actúa sobre las descripciones de los PR; de eso se ocupa `.claude/settings.json`.

## Documentación

- [Arquitectura](docs/ARQUITECTURA.md)
- [Estructura del repositorio](docs/ESTRUCTURA.md)
- [Progreso](docs/PROGRESO.md)
- [Documento original (PDF)](<docs/Arquitectura VectorTrack con NoSQL.pdf>)

## Configuración

Las variables de entorno van en un archivo `.env` local, que no se sube al repositorio; `.env.example` las lista todas. El contenedor `postgres-init` crea en cada arranque la base y el usuario que falten; si un usuario ya existe, no cambia su contraseña aunque cambie en `.env`.
