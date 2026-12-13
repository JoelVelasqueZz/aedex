# Geobase: consultas geográficas con y sin índice

Datos **SIMULADOS** (barrios aproximados dibujados a mano; no son límites oficiales): 5 barrios, 300 viviendas, 25 ovitrampas y 12 focos, más una copia ampliada de 30000 viviendas.
Ejecutado el 2026-12-13 con MongoDB 8.3.13. Generado por [`explain-geobase.js`](explain-geobase.js); los tiempos son la mediana de 5 corridas y dependen del equipo.

## Comparativa

| Consulta | Índice | Momento | Plan | Devueltos | Docs examinados | Claves examinadas | ms |
|---|---|---|---|---|---|---|---|
| Ovitrampas cercanas (`$near`, 500 m) | ovitrampas `{ubicacion:'2dsphere'}` | sin índice | no se puede ejecutar (`NoQueryExecutionPlans`) | - | - | - | - |
| Ovitrampas cercanas (`$near`, 500 m) | ovitrampas `{ubicacion:'2dsphere'}` | con índice | GEO_NEAR_2DSPHERE < FETCH < IXSCAN | 2 | 3 | 9 | 0 |
| 5 ovitrampas más cercanas (`$geoNear`) | ovitrampas `{ubicacion:'2dsphere'}` | sin índice | no se puede ejecutar (`IndexNotFound`) | - | - | - | - |
| 5 ovitrampas más cercanas (`$geoNear`) | ovitrampas `{ubicacion:'2dsphere'}` | con índice | GEO_NEAR_2DSPHERE < FETCH < IXSCAN (por anillos) | 5 | 25 | 49 | 3 |
| Viviendas a 200 m de un foco (`$geoNear`) | viviendas `{ubicacion:'2dsphere'}` | sin índice | no se puede ejecutar (`IndexNotFound`) | - | - | - | - |
| Viviendas a 200 m de un foco (`$geoNear`) | viviendas `{ubicacion:'2dsphere'}` | con índice | GEO_NEAR_2DSPHERE < FETCH < IXSCAN | 5 | 6 | 18 | 0 |
| Viviendas en un barrio (`$geoWithin` polígono) | viviendas `{ubicacion:'2dsphere'}` | sin índice | COLLSCAN | 90 | 300 | 0 | 0 |
| Viviendas en un barrio (`$geoWithin` polígono) | viviendas `{ubicacion:'2dsphere'}` | con índice | FETCH < IXSCAN | 90 | 96 | 109 | 0 |
| Viviendas en un círculo de 200 m (`$centerSphere`) | viviendas `{ubicacion:'2dsphere'}` | sin índice | COLLSCAN | 5 | 300 | 0 | 0 |
| Viviendas en un círculo de 200 m (`$centerSphere`) | viviendas `{ubicacion:'2dsphere'}` | con índice | FETCH < IXSCAN | 5 | 6 | 26 | 0 |
| Barrio que contiene un punto (`$geoIntersects`) | barrios `{geometria:'2dsphere'}` | sin índice | COLLSCAN | 1 | 5 | 0 | 0 |
| Barrio que contiene un punto (`$geoIntersects`) | barrios `{geometria:'2dsphere'}` | con índice | FETCH < IXSCAN | 1 | 1 | 6 | 0 |
| Focos a 500 m de un punto (`$centerSphere`) | focos `{ubicacion:'2dsphere'}` | sin índice | COLLSCAN | 1 | 12 | 0 | 0 |
| Focos a 500 m de un punto (`$centerSphere`) | focos `{ubicacion:'2dsphere'}` | con índice | FETCH < IXSCAN | 1 | 1 | 7 | 0 |
| Viviendas de un barrio por `barrio_id` | viviendas `{barrio_id:1}` | sin índice | COLLSCAN | 90 | 300 | 0 | 0 |
| Viviendas de un barrio por `barrio_id` | viviendas `{barrio_id:1}` | con índice | FETCH < IXSCAN | 90 | 90 | 90 | 0 |
| Densidad de focos por barrio (`$lookup`) | focos y viviendas `{barrio_id:1}` | sin índice | EQ_LOOKUP(HashJoin) < EQ_LOOKUP(HashJoin) < PROJECTION_SIMPLE < COLLSCAN | 5 | 317 | 0 | 2 |
| Densidad de focos por barrio (`$lookup`) | focos y viviendas `{barrio_id:1}` | con índice | EQ_LOOKUP(IndexedLoopJoin) < EQ_LOOKUP(IndexedLoopJoin) < PROJECTION_SIMPLE < COLLSCAN | 5 | 317 | 312 | 2 |
| x100: viviendas en un barrio | viviendas_escala `{ubicacion:'2dsphere'}` | sin índice | COLLSCAN | 8763 | 30000 | 0 | 37 |
| x100: viviendas en un barrio | viviendas_escala `{ubicacion:'2dsphere'}` | con índice | FETCH < IXSCAN | 8763 | 9617 | 9631 | 26 |
| x100: viviendas en un círculo de 200 m | viviendas_escala `{ubicacion:'2dsphere'}` | sin índice | COLLSCAN | 520 | 30000 | 0 | 35 |
| x100: viviendas en un círculo de 200 m | viviendas_escala `{ubicacion:'2dsphere'}` | con índice | FETCH < IXSCAN | 520 | 708 | 737 | 2 |

## Cómo leer la tabla

- **COLLSCAN**: MongoDB revisa todos los documentos de la colección. **IXSCAN**: recorre el índice y solo abre los candidatos.
- `docsExamined` cerca de `devueltos` indica un índice selectivo. Con 5 a 300 documentos los milisegundos son casi 0; la diferencia que importa está en los documentos examinados y en la copia x100.
- En un 2dsphere las claves son celdas S2: `keysExamined` puede superar a `docsExamined`.
- `$near` y `$geoNear` **no se pueden ejecutar sin índice**, así que no tienen "antes" medible. La consulta comparable que sí corre sin índice es `$geoWithin` con `$centerSphere`.

## Para qué sirve cada índice

| Índice | Para qué |
|---|---|
| `ovitrampas {ubicacion: "2dsphere"}` | `$near` y `$geoNear` ordenan por distancia y **exigen** un índice geográfico: sin él la consulta falla. |
| `viviendas {ubicacion: "2dsphere"}` | Radio de intervención (`$geoNear` con `maxDistance`) y viviendas dentro de un barrio o círculo (`$geoWithin`), que sin índice obligan a recorrer todo. |
| `barrios {geometria: "2dsphere"}` | En qué barrio cae un punto (`$geoIntersects`). Con solo 5 polígonos la ganancia es mínima; además rechaza polígonos abiertos o que se cruzan. |
| `focos {ubicacion: "2dsphere"}` | Focos cerca de un punto. Los endpoints de esta fase buscan el foco por `_id`; el índice queda para las consultas por cercanía. |
| `viviendas {barrio_id: 1}` y `focos {barrio_id: 1}` | Buscar por barrio sin geometría: en el `find` por `barrio_id` se examinan solo las viviendas de ese barrio. |

**La densidad no mejora con `{barrio_id: 1}`**: el pipeline cuenta todos los focos y viviendas de todos los barrios, así que cada documento hay que leerlo de todos modos. Sin índice MongoDB resuelve el `$lookup` con un *hash join*; con índice usa *indexed loop join* y además lee claves. El índice se justifica por las consultas filtradas por barrio, no por este agregado.

`barrio_id` se guarda en cada punto al sembrar (calculado con `$geoIntersects`) porque `$lookup` no admite un operador geográfico con la geometría del documento de entrada. La siembra comprueba antes que los barrios no se toquen y que cada punto caiga en exactamente uno.

`area_km2` es una **aproximación**: fórmula del cordón sobre una proyección equirectangular local (longitud por el coseno de la latitud). Es válida para una zona pequeña cerca del ecuador como Machala, con error muy por debajo del 1 %; no es un cálculo geodésico.

## Resultados

5 ovitrampas más cercanas a `[-79.958,-3.258]`:

| Ovitrampa | Barrio | Distancia (m) |
|---|---|---|
| ovi-06 | barrio-01 | 334.2 |
| ovi-04 | barrio-01 | 350.7 |
| ovi-01 | barrio-01 | 661.6 |
| ovi-07 | barrio-01 | 689.5 |
| ovi-02 | barrio-01 | 694.9 |

Barrio que contiene ese punto: **Centro (simulado)** (`barrio-01`).

Radio de intervención de 200 m por foco:

| Foco | Fecha | Huevos | Viviendas a visitar |
|---|---|---|---|
| foco-01 | 2026-11-21 | 78 | 5 |
| foco-02 | 2026-11-27 | 81 | 7 |
| foco-03 | 2026-11-10 | 6 | 6 |
| foco-04 | 2026-12-11 | 65 | 5 |
| foco-05 | 2026-11-17 | 60 | 1 |
| foco-06 | 2026-11-15 | 112 | 0 |
| foco-07 | 2026-12-01 | 41 | 7 |
| foco-08 | 2026-11-23 | 85 | 2 |
| foco-09 | 2026-12-02 | 51 | 1 |
| foco-10 | 2026-12-04 | 90 | 4 |
| foco-11 | 2026-11-27 | 94 | 3 |
| foco-12 | 2026-11-06 | 98 | 0 |

Viviendas únicas a visitar entre todos los focos: **35**.

Densidad de focos por barrio:

| Barrio | Área (km2, aprox.) | Focos | Viviendas | Huevos | Focos por km2 |
|---|---|---|---|---|---|
| Centro (simulado) | 2.012 | 5 | 90 | 290 | 2.485 |
| Las Brisas (simulado) | 2.040 | 3 | 60 | 226 | 1.471 |
| La Providencia (simulado) | 1.548 | 2 | 60 | 153 | 1.292 |
| El Bosque (simulado) | 2.129 | 1 | 55 | 94 | 0.47 |
| Puerto Bolívar (simulado) | 2.249 | 1 | 35 | 98 | 0.445 |

## Documentos rechazados

| Caso | Quién lo rechaza | Código |
|---|---|---|
| Longitud fuera de rango | validador $jsonSchema | 121 |
| source distinto de SIMULADO | validador $jsonSchema | 121 |
| Anillo sin cerrar | índice 2dsphere | 16755 |
| Anillo que se cruza | índice 2dsphere | 16755 |
