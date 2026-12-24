# Evidencias NoSQL

## Índices y validación de esquema

[`explain-inspecciones.js`](explain-inspecciones.js) siembra datos **simulados** en una base aparte (`evidencias_inspeccion`, que borra al terminar), ejecuta `explain("executionStats")` sobre cinco consultas sin y con índices, e intenta una inserción inválida en `inspection_db.inspecciones`. Resultado de la última corrida: [`explain-inspecciones.md`](explain-inspecciones.md).

Requiere el stack arriba (`docker compose up -d --build`). Desde la raíz, en PowerShell:

```powershell
docker compose cp docs/evidencias/explain-inspecciones.js mongo1:/tmp/explain-inspecciones.js
docker compose exec -T mongo1 sh -c "mongosh 'mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0' --quiet --file /tmp/explain-inspecciones.js > /tmp/explain-inspecciones.md"
docker compose cp mongo1:/tmp/explain-inspecciones.md docs/evidencias/explain-inspecciones.md
```

Las consultas geográficas se miden con `$geoWithin` porque `$near` no puede ejecutarse sin índice 2dsphere (no habría "antes").

## Parroquias (consultas geográficas con límites oficiales)

[`explain-parroquias.js`](explain-parroquias.js) mide `$geoIntersects` y `$geoWithin` sobre las 64 parroquias, con y sin índice `2dsphere`. Solo lee. Resultado: [`parroquias.md`](parroquias.md).

```powershell
docker compose cp docs/evidencias/explain-parroquias.js mongo1:/tmp/explain-parroquias.js
docker compose exec -T mongo1 sh -c "mongosh 'mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0' --quiet --file /tmp/explain-parroquias.js > /tmp/parroquias.md"
docker compose cp mongo1:/tmp/parroquias.md docs/evidencias/parroquias.md
```

## Geobase (consultas geográficas)

[`explain-geobase.js`](explain-geobase.js) copia `vectortrack_geolab` (datos **simulados**) a `evidencias_geolab`, sin índices, mide las consultas, crea los mismos índices que el servicio, mide otra vez y borra la copia. Solo borra una base que se llame exactamente `evidencias_geolab`; no toca `inspection_db` ni escribe en `vectortrack_geolab`. Resultado: [`geobase.md`](geobase.md).

Requiere el stack arriba. Desde la raíz, en PowerShell:

```powershell
docker compose exec inspection-service node dist/geolab/sembrar.js
```

```powershell
docker compose cp docs/evidencias/explain-geobase.js mongo1:/tmp/explain-geobase.js
docker compose exec -T mongo1 sh -c "mongosh 'mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0' --quiet --file /tmp/explain-geobase.js > /tmp/geobase.md"
docker compose cp mongo1:/tmp/geobase.md docs/evidencias/geobase.md
```
