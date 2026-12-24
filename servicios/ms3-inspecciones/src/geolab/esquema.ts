import { Db, Document } from 'mongodb';
import { aplicarEsquema, Indices } from '../mongo/esquema';
import { TIPOS_INTERVENCION } from '../demo/territorio';
import { SOURCE } from './modelo';

const texto = { bsonType: 'string' };
const source = { enum: [SOURCE] };
/** [longitud, latitud] dentro de rango. */
const posicion = {
  bsonType: 'array',
  minItems: 2,
  maxItems: 2,
  items: [
    { bsonType: 'number', minimum: -180, maximum: 180 },
    { bsonType: 'number', minimum: -90, maximum: 90 },
  ],
};
const geojson = (type: string, coordinates: Document) => ({
  bsonType: 'object',
  required: ['type', 'coordinates'],
  properties: { type: { enum: [type] }, coordinates },
});
const punto = geojson('Point', posicion);
/** Un anillo cerrado necesita al menos 4 posiciones; el cierre lo exige el índice 2dsphere. */
const poligono = geojson('Polygon', {
  bsonType: 'array',
  minItems: 1,
  items: { bsonType: 'array', minItems: 4, items: posicion },
});

const esquema = (properties: Document) => ({
  bsonType: 'object',
  required: Object.keys(properties),
  properties: { _id: texto, ...properties },
});
const enBarrio = { barrio_id: texto, ubicacion: punto, source };

const VALIDADORES: Record<string, Document> = {
  barrios: esquema({ nombre: texto, geometria: poligono, area_km2: { bsonType: 'number' }, source }),
  viviendas: esquema(enBarrio),
  ovitrampas: esquema(enBarrio),
  focos: esquema({
    ...enBarrio,
    ovitrampa_id: texto,
    fecha: { bsonType: 'date' },
    huevos: { bsonType: 'int', minimum: 1 },
  }),
  intervenciones: esquema({
    barrio_id: texto, zona_id: texto, tipo: { enum: [...TIPOS_INTERVENCION] }, fecha: { bsonType: 'date' }, source, canton: texto, lote: texto,
  }),
};

const INDICES: Indices = {
  barrios: [[{ geometria: '2dsphere' }]],
  viviendas: [[{ ubicacion: '2dsphere' }], [{ barrio_id: 1 }]],
  ovitrampas: [[{ ubicacion: '2dsphere' }]],
  focos: [[{ ubicacion: '2dsphere' }], [{ barrio_id: 1 }]],
  intervenciones: [[{ fecha: -1 }], [{ barrio_id: 1, fecha: -1 }]],
};

export const prepararGeolab = (db: Db): Promise<void> => aplicarEsquema(db, VALIDADORES, INDICES);
