# Indices: explain() antes y despues

Datos **simulados**: 20000 inspecciones y 500 trampas en la base `evidencias_inspeccion`.
Ejecutado el 2026-12-13 con MongoDB 8.3.13. Los tiempos dependen del equipo.

| Consulta | Indice | | Plan | Devueltos | Docs examinados | Claves examinadas | ms |
|---|---|---|---|---|---|---|---|
| Historial de una trampa | `{ objeto_id: 1, timestamp: -1 }` | antes | SORT < COLLSCAN | 38 | 20000 | 0 | 9 |
| Historial de una trampa | `{ objeto_id: 1, timestamp: -1 }` | despues | FETCH < IXSCAN | 38 | 38 | 38 | 2 |
| Inspecciones de una zona en una semana | `{ zona_id: 1, timestamp: -1 }` | antes | SORT < COLLSCAN | 154 | 20000 | 0 | 11 |
| Inspecciones de una zona en una semana | `{ zona_id: 1, timestamp: -1 }` | despues | FETCH < IXSCAN | 154 | 154 | 154 | 1 |
| Pendientes de publicar | `parcial { timestamp: -1 } sobre sincronizado:false` | antes | SORT < COLLSCAN | 102 | 20000 | 0 | 9 |
| Pendientes de publicar | `parcial { timestamp: -1 } sobre sincronizado:false` | despues | FETCH < IXSCAN | 102 | 102 | 102 | 0 |
| Inspecciones a 30 m de un punto | `{ gps: '2dsphere' }` | antes | COLLSCAN | 38 | 20000 | 0 | 24 |
| Inspecciones a 30 m de un punto | `{ gps: '2dsphere' }` | despues | FETCH < IXSCAN | 38 | 38 | 45 | 1 |
| Trampas a 30 m del tecnico (geocerca) | `{ ubicacion: '2dsphere' }` | antes | COLLSCAN | 1 | 500 | 0 | 1 |
| Trampas a 30 m del tecnico (geocerca) | `{ ubicacion: '2dsphere' }` | despues | FETCH < IXSCAN | 1 | 1 | 8 | 0 |

## Validacion de esquema ($jsonSchema)

Insercion invalida en `inspection_db.inspecciones` (huevos negativos y faltan campos obligatorios):

```
Rechazado, codigo 121: Document failed validation
```
