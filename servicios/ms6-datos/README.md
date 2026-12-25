# datos-service (ms6)

Series **reales y agregadas** de dengue, clima y El Niño por provincia. Go, base propia
`vectortrack_datos` en el replica set `rs0` (sin autenticación en desarrollo, como el resto de
bases Mongo). Fuentes, licencias y límites: [docs/fase5/FUENTES.md](../../docs/fase5/FUENTES.md).

```powershell
docker compose up -d --build datos-service
docker compose exec datos-service datos-service ingest todas     # o una fuente: noaa_oni, obsalud...
```

La primera carga baja unos 130 MB y tarda unos 10 minutos: Open-Meteo limita las consultas por
minuto, así que se pide una provincia cada 20 s. Las descargas quedan en el volumen `datos-cache`;
con `DATOS_MODO_OFFLINE=true` se ingiere solo desde ahí.

## API (puerto 8086, JWT de auth-service)

| Ruta | Rol |
|---|---|
| `GET /salud` | ninguno |
| `GET /api/publico/tendencia`: 26 últimas semanas de El Oro, sin parámetros; caché `cache:publico:tendencia` (10 min) | ninguno |
| `GET /api/datos/situacion/ciudadano` | cualquiera |
| `GET /api/datos/provincias`, `series?provincia=EL_ORO&desde=2025-01&hasta=2026-48`, `ranking?semanas=4`, `enos`, `situacion`, `fuentes`, `ingestas` | SUPERVISOR, ADMIN, SERVICIO (interno) |
| `POST /api/datos/ingestas` `{"fuente":"noaa_oni"}` (vacío = todas); responde 202 | ADMIN |

La petición solo elige el nombre de una fuente: las URL salen de `config/fuentes.yaml`.
Al terminar una ingesta con cambios se publica `datos.updated` en el stream `eventos:datos`.

## Configuración

- `config/provincias.yaml`: agregar o cambiar una provincia es editar este archivo.
- `config/fuentes.yaml`: URL, licencia, cita y sha256 fijado.
- `datos/gacetas_msp.csv`: generado con `extraccion/extraer.py` (ver abajo).

## Gacetas del MSP

```powershell
docker build -t vt-extraccion-gacetas servicios/ms6-datos/extraccion
docker run --rm -v "${PWD}/ruta-del-pdf:/entrada:ro" -v "${PWD}/servicios/ms6-datos/datos:/salida" vt-extraccion-gacetas /entrada/gaceta.pdf --url https://www.salud.gob.ec/... --semana 48 --salida /salida
```

Las filas que no pasan la validación quedan `REVISION_MANUAL` en el CSV y en `gacetas_revision.md`.

## Pruebas

```powershell
docker run --rm -v "${PWD}/servicios/ms6-datos:/app" -v vectortrack-go-mod:/go/pkg/mod -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app golang:1.26-alpine sh -c "go vet ./... && go test ./..."
```
