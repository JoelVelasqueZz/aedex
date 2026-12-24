/**
 * Parroquias de El Oro. Las 64 oficiales (CONALI) son la única división que suma: cada ovitrampa
 * está en una sola. Las urbanas (Prefectura de El Oro) van en otra colección,
 * como subdivisión de una oficial; si falta su carpeta, todo funciona con las 64.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Db } from 'mongodb';
import { Punto, Trampa } from '../dominio';

export const OFICIALES = 'parroquias';
export const URBANAS = 'parroquias_urbanas';
export const ARCHIVO_OFICIALES = 'parroquias.json.gz';
export const ARCHIVO_URBANAS = join('urbanas-prefectura', 'parroquias-urbanas.json.gz');

export interface MultiPoligono {
  type: 'MultiPolygon' | 'Polygon';
  coordinates: unknown[];
}

interface Comun {
  _id: string;
  nombre: string;
  canton: string;
  /** La de la fuente: con ella se asigna. */
  geometria: MultiPoligono;
  /** Con menos vértices, solo para dibujar. */
  geometria_mapa: MultiPoligono;
  fuente: string;
  licencia: string;
  /** Huella del archivo: si no cambia, no se vuelve a cargar. */
  version: string;
}

export interface Parroquia extends Comun {
  cabecera: boolean;
  area_km2: number;
  edicion: string;
}

export interface ParroquiaUrbana extends Comun {
  /** La oficial en la que se cuentan sus datos. */
  parroquia_id: string;
  nota?: string;
}

/** Las urbanas llevan otro prefijo para que nunca se confundan con un código oficial. */
export const idUrbana = (codigo: string) => `u${codigo}`;

async function leer(ruta: string): Promise<{ datos: any; version: string } | null> {
  let bytes: Buffer;
  try {
    bytes = await readFile(ruta);
  } catch (e) {
    if ((e as { code?: string }).code === 'ENOENT') return null;
    throw e;
  }
  return { datos: JSON.parse(gunzipSync(bytes).toString('utf8')), version: createHash('sha256').update(bytes).digest('hex').slice(0, 16) };
}

/** Deja en la colección exactamente `documentos`. */
async function reemplazar<T extends Comun>(db: Db, nombre: string, documentos: T[]): Promise<void> {
  const coleccion = db.collection<Comun>(nombre);
  const [version] = documentos.map((d) => d.version);
  if (documentos.length && (await coleccion.countDocuments({ version })) === documentos.length
    && (await coleccion.countDocuments()) === documentos.length) return;
  if (documentos.length) {
    await coleccion.bulkWrite(documentos.map((d) => ({ replaceOne: { filter: { _id: d._id }, replacement: d as Comun, upsert: true } })));
  }
  await coleccion.deleteMany({ _id: { $nin: documentos.map((d) => d._id) } });
}

/** Idempotente. `conUrbanas: false` las quita aunque el archivo exista. */
export async function cargarParroquias(db: Db, carpeta: string, conUrbanas: boolean) {
  const oficiales = await leer(join(carpeta, ARCHIVO_OFICIALES));
  if (!oficiales) throw new Error(`Falta ${ARCHIVO_OFICIALES} en ${carpeta}`);
  const { fuente, licencia, edicion, parroquias } = oficiales.datos;
  await reemplazar<Parroquia>(db, OFICIALES, parroquias.map((p: any) => ({
    _id: p.codigo, nombre: p.nombre, canton: p.canton, cabecera: p.cabecera, area_km2: p.area_km2,
    geometria: p.geometria, geometria_mapa: p.geometria_mapa, fuente, licencia, edicion, version: oficiales.version,
  })));

  const urbanas = conUrbanas ? await leer(join(carpeta, ARCHIVO_URBANAS)) : null;
  await reemplazar<ParroquiaUrbana>(db, URBANAS, (urbanas?.datos.parroquias ?? []).map((p: any) => ({
    _id: idUrbana(p.codigo_cne), nombre: p.nombre, canton: p.canton, parroquia_id: p.parroquia_oficial,
    ...(p.nota && { nota: p.nota }),
    geometria: p.geometria, geometria_mapa: p.geometria_mapa,
    fuente: urbanas!.datos.fuente, licencia: urbanas!.datos.licencia, version: urbanas!.version,
  })));
  await asignarTrampas(db);
  return { oficiales: parroquias.length as number, urbanas: (urbanas?.datos.parroquias.length ?? 0) as number };
}

export type Lugar = Pick<Trampa, 'parroquia_id' | 'urbana_id'>;

/** En qué parroquia cae un punto. En el borde exacto de dos, gana el código menor. */
export async function lugarDe(db: Db, ubicacion: Punto): Promise<Lugar> {
  const en = (coleccion: string, filtro: object = {}) =>
    db.collection<Comun>(coleccion).findOne(
      { ...filtro, geometria: { $geoIntersects: { $geometry: ubicacion } } } as object,
      { projection: { _id: 1 }, sort: { _id: 1 } },
    );
  const oficial = await en(OFICIALES);
  // La urbana solo vale dentro de su oficial: así ninguna subdivisión suma más que su total
  const urbana = oficial && (await en(URBANAS, { parroquia_id: oficial._id }));
  return { ...(oficial && { parroquia_id: oficial._id }), ...(urbana && { urbana_id: urbana._id }) };
}

/** Actualización de MongoDB que pone lo que hay y quita lo que ya no corresponde. */
export function cambioDeLugar({ parroquia_id, urbana_id }: Lugar) {
  const quitar = { ...(!parroquia_id && { parroquia_id: '' as const }), ...(!urbana_id && { urbana_id: '' as const }) };
  return {
    poner: { ...(parroquia_id && { parroquia_id }), ...(urbana_id && { urbana_id }) },
    quitar: Object.keys(quitar).length ? { $unset: quitar } : {},
  };
}

/** Solo escribe `parroquia_id` y `urbana_id`, y solo si cambian. */
export async function asignarTrampas(db: Db): Promise<number> {
  const trampas = db.collection<Trampa>('trampas');
  let cambiadas = 0;
  for (const t of await trampas.find().toArray()) {
    const lugar = await lugarDe(db, t.ubicacion);
    if (lugar.parroquia_id === t.parroquia_id && lugar.urbana_id === t.urbana_id) continue;
    const { poner, quitar } = cambioDeLugar(lugar);
    await trampas.updateOne({ _id: t._id }, { ...(Object.keys(poner).length && { $set: poner }), ...quitar });
    cambiadas++;
  }
  return cambiadas;
}
