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
