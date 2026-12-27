import { CreateIndexesOptions, Db, Document, IndexSpecification } from 'mongodb';
import { CANALES, CODIGO_PARROQUIA, CANTONES, ESTADOS, ESTADOS_AGUA, ESTADOS_REPORTE, MAXIMO_HISTORIAL, MOTIVOS, TIPOS, TIPOS_CRIADERO } from '../dominio';

const texto = { bsonType: 'string' };
const fecha = { bsonType: 'date' };
const booleano = { bsonType: 'bool' };
const punto = {
  bsonType: 'object',
  required: ['type', 'coordinates'],
  properties: {
    type: { enum: ['Point'] },
    coordinates: { bsonType: 'array', minItems: 2, maxItems: 2, items: { bsonType: 'number' } },
  },
};

/** El anillo cerrado y sin cruces lo exige el índice 2dsphere. */
const poligonos = {
  bsonType: 'object',
  required: ['type', 'coordinates'],
  properties: { type: { enum: ['Polygon', 'MultiPolygon'] }, coordinates: { bsonType: 'array', minItems: 1 } },
};
const parroquia = {
  _id: texto, nombre: texto, canton: { enum: [...CANTONES] }, geometria: poligonos, geometria_mapa: poligonos,
  fuente: texto, licencia: texto, version: texto,
};

/** Un cambio de revisión. Todo lo de revision es opcional en el reporte: los anteriores siguen siendo válidos. */
const cambioRevision = {
  bsonType: 'object',
  required: ['estado', 'revisor_id', 'en'],
  additionalProperties: false,
  properties: {
    estado: { enum: [...ESTADOS_REPORTE] },
    motivo: { enum: MOTIVOS },
    revisor_id: { bsonType: ['string', 'null'] },
    en: fecha,
  },
};

const VALIDADORES: Record<string, Document> = {
  trampas: {
    bsonType: 'object',
    required: ['_id', 'tipo', 'estado', 'zona_id', 'ubicacion', 'actualizado_en'],
    properties: {
      _id: texto,
      nombre: texto,
      tipo: { enum: TIPOS },
      estado: { enum: ESTADOS },
      zona_id: texto,
      ubicacion: punto,
      // Opcionales: los calcula este servicio con $geoIntersects
      parroquia_id: texto,
      urbana_id: texto,
      instalada_en: fecha,
      actualizado_en: fecha,
    },
  },
  parroquias: {
    bsonType: 'object',
    required: [...Object.keys(parroquia), 'cabecera', 'area_km2', 'edicion'],
    additionalProperties: false,
    properties: { ...parroquia, cabecera: booleano, area_km2: { bsonType: 'number' }, edicion: texto },
  },
  parroquias_urbanas: {
    bsonType: 'object',
    required: [...Object.keys(parroquia), 'parroquia_id'],
    additionalProperties: false,
    properties: { ...parroquia, parroquia_id: texto, nota: texto },
  },
  inspecciones: {
    bsonType: 'object',
    required: [
      '_id', 'objeto_id', 'tipo', 'zona_id', 'tecnico_id', 'canal', 'timestamp', 'gps', 'validacion',
      'formulario', 'fotos', 'sincronizado', 'capturada_offline', 'recibido_en',
    ],
    properties: {
      _id: texto,
      objeto_id: texto,
      tipo: { enum: TIPOS },
      zona_id: texto,
      tecnico_id: { bsonType: ['int', 'long'] },
      canal: { enum: CANALES },
      timestamp: fecha,
      gps: punto,
      validacion: {
        bsonType: 'object',
        required: ['firma_ok', 'manual', 'en_geocerca'],
        properties: { firma_ok: booleano, manual: booleano, en_geocerca: booleano, distancia_m: { bsonType: 'number' } },
      },
      formulario: {
        bsonType: 'object',
        required: ['estado', 'huevos'],
        properties: {
          estado: { enum: ESTADOS_AGUA },
          huevos: { bsonType: 'int', minimum: 0 },
          observaciones: texto,
        },
      },
      fotos: { bsonType: 'array', items: { bsonType: 'objectId' } },
      sincronizado: booleano,
      capturada_offline: booleano,
      recibido_en: fecha,
    },
  },
  reportes_ciudadanos: {
    bsonType: 'object',
    required: ['_id', 'usuario_id', 'tipo_criadero', 'ubicacion', 'simulado', 'creado_en'],
    additionalProperties: false,
    properties: {
      _id: texto,
      usuario_id: texto,
      tipo_criadero: { enum: [...TIPOS_CRIADERO] },
      ubicacion: punto,
      foto: { bsonType: 'objectId' },
      // Opcionales, añadidos para la revisión por supervisión (ver dominio.ts)
      canton: { enum: [...CANTONES] },
      publicar_foto: booleano,
      ubicacion_aproximada: booleano,
      revision: {
        bsonType: 'object',
        required: ['estado', 'revisor_id', 'actualizado_en', 'historial'],
        additionalProperties: false,
        properties: {
          estado: { enum: [...ESTADOS_REPORTE] },
          motivo: { enum: MOTIVOS },
          revisor_id: { bsonType: ['string', 'null'] },
          actualizado_en: fecha,
          historial: { bsonType: 'array', maxItems: MAXIMO_HISTORIAL, items: cambioRevision },
        },
      },
      simulado: booleano,
      creado_en: fecha,
      lote: texto,
    },
  },
  // Qué parroquias recorre cada técnico; _id es su usuario de auth-service
  asignaciones: {
    bsonType: 'object',
    required: ['_id', 'parroquias', 'asignado_por', 'actualizado_en'],
    additionalProperties: false,
    properties: {
      _id: { bsonType: ['int', 'long'] },
      parroquias: { bsonType: 'array', uniqueItems: true, items: { bsonType: 'string', pattern: CODIGO_PARROQUIA.source } },
      // Vacío en la carga inicial
      asignado_por: { bsonType: ['int', 'long', 'null'] },
      actualizado_en: fecha,
    },
  },
  auditoria: {
    bsonType: 'object',
    required: ['creado_en', 'accion'],
    properties: { creado_en: fecha, accion: texto },
  },
};

const INDICES: Record<string, [IndexSpecification, CreateIndexesOptions?][]> = {
  trampas: [[{ ubicacion: '2dsphere' }], [{ parroquia_id: 1, urbana_id: 1 }]],
  parroquias: [[{ geometria: '2dsphere' }]],
  parroquias_urbanas: [[{ geometria: '2dsphere' }], [{ parroquia_id: 1 }]],
  inspecciones: [
    [{ gps: '2dsphere' }],
    [{ objeto_id: 1, timestamp: -1 }],
    [{ tecnico_id: 1, timestamp: -1 }],
    [{ zona_id: 1, timestamp: -1 }],
    [{ timestamp: -1 }, { partialFilterExpression: { sincronizado: false } }],
  ],
  reportes_ciudadanos: [
    [{ ubicacion: '2dsphere' }],
    [{ usuario_id: 1, creado_en: -1 }],
    [{ creado_en: 1, usuario_id: 1 }],
    // La bandeja de revisión filtra por estado y lista lo más reciente primero
    [{ 'revision.estado': 1, creado_en: -1 }],
  ],
  asignaciones: [],
  auditoria: [[{ creado_en: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 }]],
};

export type Indices = Record<string, [IndexSpecification, CreateIndexesOptions?][]>;

/** Crea (o actualiza) las colecciones con su $jsonSchema y sus índices. Idempotente. */
export const prepararEsquema = (db: Db): Promise<void> => aplicarEsquema(db, VALIDADORES, INDICES);

export async function aplicarEsquema(db: Db, validadores: Record<string, Document>, indices: Indices): Promise<void> {
  const existentes = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const [nombre, schema] of Object.entries(validadores)) {
    const opciones = { validator: { $jsonSchema: schema }, validationAction: 'error' as const };
    if (existentes.has(nombre)) await db.command({ collMod: nombre, ...opciones });
    else await db.createCollection(nombre, opciones);
    for (const [clave, extra] of indices[nombre]) await db.collection(nombre).createIndex(clave, extra);
  }
}
