# Parroquias: consultas geográficas con y sin índice

Límites **oficiales** (Organización Territorial Parroquial, Ministerio de Gobierno del Ecuador (CONALI), CC BY 4.0); ovitrampas y reportes **simulados** en su mayoría.
Ejecutado el 2026-12-24 con MongoDB 8.3.13. Generado por [`explain-parroquias.js`](explain-parroquias.js), que solo lee.

`parroquias`: 64 documentos. `trampas`: 198. `reportes_ciudadanos`: 106.

| Consulta | Plan | Devueltos | Claves examinadas | Documentos examinados |
|---|---|---|---|---|
| Parroquia de una ovitrampa (`$geoIntersects`), con índice | FETCH > IXSCAN(geometria_2dsphere) | 1 | 9 | 1 |
| La misma, sin índice | COLLSCAN | 1 | 0 | 64 |
| Ovitrampas dentro de Machala, cabecera (`$geoWithin`), con índice | FETCH > IXSCAN(ubicacion_2dsphere) | 47 | 51 | 47 |
| La misma, sin índice | COLLSCAN | 47 | 0 | 198 |
| Reportes dentro de Machala, cabecera (`$geoWithin`), con índice | FETCH > IXSCAN(ubicacion_2dsphere) | 36 | 41 | 37 |
| La misma, sin índice | COLLSCAN | 36 | 0 | 106 |
| Ovitrampas de Machala por `parroquia_id` (filtro diario) | FETCH > IXSCAN(parroquia_id_1_urbana_id_1) | 47 | 47 | 47 |

La ovitrampa `OV-0013` cae en 1 parroquia: Machala (Machala, 070150); en `trampas` está guardada `070150`.

«Sin índice» fuerza el recorrido completo con `hint({ $natural: 1 })`; no se borra ningún índice.

```javascript
const punto = { type: 'Point', coordinates: [-79.959487, -3.258855] };
db.parroquias.find({ geometria: { $geoIntersects: { $geometry: punto } } }, { nombre: 1, canton: 1 });

const machala = db.parroquias.findOne({ _id: '070150' });
db.trampas.find({ ubicacion: { $geoWithin: { $geometry: machala.geometria } } });
```
