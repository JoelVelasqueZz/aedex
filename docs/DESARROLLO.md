# Desarrollo local

Cómo levantar el proyecto está en el [README](../README.md#cómo-ejecutarlo-en-local). Aquí va lo técnico. El estado del proyecto está en [PROGRESO.md](PROGRESO.md) y el mapa de carpetas en [ESTRUCTURA.md](ESTRUCTURA.md).

## Arquitectura en local

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/arquitectura-local-oscuro.png">
  <img alt="Local: la app web (8089) y el panel (8088) los sirve nginx, que reenvía /api al gateway (8080); la app Android llega al gateway por cable USB. Todo corre con Docker Compose en la PC." src="img/arquitectura-local.png">
</picture>

## Puertos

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
| App en el navegador | `http://localhost:8089` (en desarrollo, 8100) |
| PostgreSQL + PostGIS | `localhost:5433` |
| Redis | `localhost:6380` |
| MongoDB (replica set `rs0`) | `localhost:27018`, `27019`, `27020` |

Los puertos evitan chocar con un PostgreSQL (5432) o un MongoDB (27017) instalados en el equipo, y solo escuchan en `127.0.0.1`. En desarrollo, MongoDB no tiene autenticación.

## Conectarse a MongoDB

- Desde un contenedor: `mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0`
- Desde Windows a un nodo: `mongodb://localhost:27018/?directConnection=true`
- Desde Windows al replica set completo: añadir `127.0.0.1 mongo1 mongo2 mongo3` al archivo `C:\Windows\System32\drivers\etc\hosts` (como administrador) y usar la misma URI que en un contenedor.

## Variables

Van en un archivo `.env` local, que no se sube al repositorio. [`.env.example`](../.env.example) las lista todas con su explicación. El contenedor `postgres-init` crea en cada arranque la base y el usuario que falten; si un usuario ya existe, no cambia su contraseña aunque cambie en `.env`.

## Panel y app sin Docker

Con el stack levantado y Node instalado:

```powershell
cd web; npm install; npm start
```

```powershell
cd movil; npm install; npx ionic serve
```

## Pruebas

Los servicios se compilan y prueban en contenedores, desde la raíz. No hay linter configurado.

auth-service (para epi-service, cambiar la carpeta por `servicios/ms5-epi`):

```powershell
docker run --rm -v "${PWD}/servicios/ms1-auth:/app" -v vectortrack-m2:/root/.m2 -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app maven:3.9-eclipse-temurin-21 mvn -B test
```

tag-service:

```powershell
docker run --rm -v "${PWD}/servicios/ms2-etiquetas:/app" -v vectortrack-tag-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
```

inspection-service:

```powershell
docker run --rm -v "${PWD}/servicios/ms3-inspecciones:/app" -v vectortrack-inspection-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
```

datos-service:

```powershell
docker run --rm -v "${PWD}/servicios/ms6-datos:/app" -v vectortrack-go-mod:/go/pkg/mod -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app golang:1.26-alpine sh -c "go vet ./... && go test ./..."
```

ml-service:

```powershell
docker run --rm -v "${PWD}/servicios/ms7-ml:/app" -v vectortrack-ml-pip:/root/.cache/pip -w /app python:3.12-slim sh -c "pip install -q -r requirements-dev.txt && python -m pytest -q -p no:cacheprovider"
```

App:

```powershell
docker run --rm -v "${PWD}/movil:/app" -v vectortrack-mobile-node-modules:/app/node_modules -w /app node:24-alpine sh -c "npm ci && npm test && npx ng build"
```

Panel web:

```powershell
cd web; npm test; npx ng build
```

Los comandos de los demás servicios (api-gateway y notification-service) están en sus README.

## Hooks de git

Una vez por clon:

```powershell
git config core.hooksPath .githooks
```

`.githooks/commit-msg` quita de los mensajes de commit las líneas de coautoría de Claude y «Generated with Claude». No actúa sobre las descripciones de los PR; de eso se ocupa `.claude/settings.json`.
