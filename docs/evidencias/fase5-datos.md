# Evidencias NoSQL: datos-service (Fase 5)

Base `vectortrack_datos` en el replica set `rs0`. Datos reales ingeridos el 19/12/2026.

## Colecciones

| Colección | Índice único | Validador |
|---|---|---|
| `casos_semanales` | nivel, provincia, canton, anio, semana, fuente | `$jsonSchema` |
| `clima_semanal` | provincia, anio, semana, fuente | `$jsonSchema` |
| `enos_mensual` | anio, mes, fuente | `$jsonSchema` |
| `ingestas` | — (bitácora: URL, licencia, fecha, sha256, resultado) | `$jsonSchema` |

No son time-series: la ingesta repite las mismas semanas y necesita upsert por clave natural.

## Upsert idempotente

```text
1.ª  obsalud     OK           insertadas=24446  actualizadas=0
2.ª  obsalud     SIN_CAMBIOS  insertadas=0      actualizadas=0
```

Las seis fuentes dieron `SIN_CAMBIOS` en la segunda ejecución y en modo sin conexión. Tras corregir
el extractor de la gaceta, la siguiente ingesta dio `actualizadas=94 eliminadas=26`, y la
repetición `SIN_CAMBIOS`: una corrección de la fuente no deja filas viejas.

## Validación de esquema

```javascript
db.casos_semanales.insertOne({nivel: 'PROVINCIA', casos: -1})
// Document failed validation
```

## Agregación: ranking por tasa de las últimas 4 semanas confirmadas

```javascript
db.casos_semanales.aggregate([
  // 1. Solo provincias, semanas confirmadas (sin PRELIMINAR ni REVISION_MANUAL)
  {$match: {nivel: 'PROVINCIA', canton: '', estado: 'OK', orden: {$in: [202641, 202642, 202643, 202644]}}},
  // 2. Si dos fuentes cubren la misma semana, primero la prioritaria
  {$sort: {prioridad: -1}},
  // 3. Un valor por provincia y semana
  {$group: {_id: {p: '$provincia', o: '$orden'}, casos: {$first: '$casos'}}},
  // 4. Total por provincia
  {$group: {_id: '$_id.p', casos: {$sum: '$casos'}, semanas: {$sum: 1}}},
  // 5. Población desde el catálogo de provincias
  {$lookup: {from: 'provincias', localField: '_id', foreignField: '_id', as: 'p'}},
  {$unwind: '$p'},
  // 6. Tasa por 100 000 habitantes
  {$project: {casos: 1, semanas: 1, tasa: {$round: [{$divide: [{$multiply: ['$casos', 100000]}, '$p.poblacion']}, 2]}}},
  {$sort: {tasa: -1, _id: 1}}
])
```

| Provincia | Casos (SE 41–44/2026) | Tasa por 100 000 |
|---|---|---|
| Napo | 313 | 219,70 |
| Galápagos | 35 | 114,95 |
| Manabí | 1967 | 113,63 |
| Santo Domingo | 515 | 96,53 |
| Orellana | 143 | 71,80 |

## explain(): índice compuesto

Consulta `{nivel: 'PROVINCIA', provincia: 'EL_ORO', canton: '', anio: 2026}`:

| | Devueltos | Claves examinadas | Documentos examinados | ms |
|---|---|---|---|---|
| Con el índice único | 48 | 48 | 48 | 0 |
| Forzando `$natural` | 48 | 0 | 28 490 | 13 |

## Evento en Redis

`XREVRANGE eventos:datos + - COUNT 1` tras una ingesta con cambios:
`tipo=datos.updated`, `fuente=openmeteo`, `provincias=AZUAY,…`, `desde=2012-40`, `hasta=2026-49`,
`ingesta_id=…`.

## Capturas de Compass (pendientes)

En Compass, conectar a `mongodb://127.0.0.1:27018/?directConnection=true` y guardar en
`docs/capturas/fase5/`:

1. `vectortrack_datos.casos_semanales`, pestaña Documents con el filtro `{provincia: 'EL_ORO', anio: 2026}`.
2. La pestaña Indexes de esa colección.
3. La pestaña Aggregations con el pipeline de arriba.
