# Evidencias de epi-service (19/12/2026, stack local)

Las lecturas son de inspecciones de demostración (`origen: SIMULADO`).

## Versión y colección time-series

`db.version()` en `mongo1`: **8.3.13** (admite time-series y `$lookup` sobre ellas).

```js
{ name: 'conteos_huevos', type: 'timeseries',
  options: { timeseries: { timeField: 'timestamp', metaField: 'meta', granularity: 'hours' } } }
```

Índices: `zona_fecha` `{ 'meta.zona_id': 1, timestamp: 1 }`, `inspeccion` `{ inspeccion_id: 1 }` y el
que crea MongoDB (`meta_1_timestamp_1`).

## Pipeline con $lookup

El de `ARQUITECTURA.md` (sección 5). Resultado real para `z-demo`, semana 2026-50:

```js
{ _id: { zona: 'z-demo', semana: '2026-50' }, leidas: 1, positivas: 1, huevos: 341,
  zona: [ { nombre: 'Zona demo', parroquia: 'Machala' } ] }
```

Cotejo con `inspection_db.inspecciones` (misma zona, semana y tipo): 19 inspecciones, 341 huevos,
1 ovitrampa.

## El pipeline usa el índice (explain)

`db.conteos_huevos.explain('executionStats').aggregate(pipeline, { hint: 'zona_fecha' })`, plan ganador:

```
GROUP
└─ UNPACK_TS_BUCKET
   └─ FETCH  (system.buckets.conteos_huevos)
      └─ IXSCAN  indexName: 'zona_fecha'
                 keyPattern: { 'meta.zona_id': 1, 'control.min.timestamp': 1, 'control.max.timestamp': 1 }
                 indexBounds 'meta.zona_id': ["z-demo", "z-demo"]
nReturned: 1, totalKeysExamined: 1, totalDocsExamined: 1
```

**Por qué hay `hint`:** sin él, con tan pocos datos, el planificador eligió `CLUSTERED_IXSCAN` (recorrer
los buckets por fecha), cuyo coste crece con todas las zonas. La prueba `elPipelineUsaElIndicePorZona`
explica la misma consulta que usa el servicio y mira solo el plan ganador.

## Redis Streams

`XINFO GROUPS` tras las pruebas: grupo `epi-service` en `eventos:inspecciones` (22 entradas) y
`eventos:zonas` (2), con `pending 0` y `lag 0`; ambas colas de errores vacías. En
`eventos:inspecciones` convive con `notification-service`, cada uno con su avance.

## Caché

`cache:indicadores:z-demo:2026-50`, `TTL` 300 s. Mediana de 15 consultas por el gateway:
**26,6 ms sin caché** y **13,8 ms con caché** (una zona y una semana, en este equipo; medido antes de
añadir el `hint`). Al llegar otra inspección la clave desaparece (`EXISTS` 0) y la respuesta pasa de
329 a 341 huevos.

Pendiente: capturas de Compass (colección `conteos_huevos` y su pestaña Indexes).
