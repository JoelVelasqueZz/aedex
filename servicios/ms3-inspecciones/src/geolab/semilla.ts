import { Db } from 'mongodb';
import { generarDatos } from './datos';
import { prepararGeolab } from './esquema';
import { Barrio, CAPAS, Capa, Datos, Intervencion, Vivienda } from './modelo';

const TEMPORAL = 'tmp_siembra_barrios';

/**
 * Comprueba con MongoDB, sobre una colección temporal, que ningún barrio toca a
 * otro y que cada punto cae en exactamente uno. Devuelve punto -> barrio.
 * Se ejecuta ANTES de escribir: si falla, las colecciones no cambian.
 */
async function asignarBarrios(db: Db, barrios: Barrio[], puntos: Vivienda[]): Promise<Map<string, string>> {
  const tmp = db.collection<Barrio>(TEMPORAL);
  await tmp.drop().catch(() => undefined);
  try {
    await tmp.createIndex({ geometria: '2dsphere' });
    await tmp.insertMany(barrios.map((b) => ({ ...b })));
    const cortan = (geometria: object) =>
      tmp.find({ geometria: { $geoIntersects: { $geometry: geometria } } }, { projection: { _id: 1 } }).toArray();

    for (const b of barrios) {
      const otros = (await cortan(b.geometria)).filter((o) => o._id !== b._id);
      if (otros.length) throw new Error(`Los barrios ${b._id} y ${otros[0]._id} se traslapan`);
    }
    const asignados = new Map<string, string>();
    for (const p of puntos) {
      const en = await cortan(p.ubicacion);
      if (en.length !== 1) throw new Error(`${p._id} cae en ${en.length} barrios; debe caer en exactamente 1`);
      asignados.set(p._id, en[0]._id);
    }
    return asignados;
  } finally {
    await tmp.drop().catch(() => undefined);
  }
}

/** Siembra idempotente: mismos _id y contenido en cada corrida; lo que sobra se borra. */
export async function sembrarGeolab(db: Db, datos: Datos = generarDatos()): Promise<Record<Capa, number>> {
  await prepararGeolab(db);
  const barrioDe = await asignarBarrios(db, datos.barrios, [...datos.viviendas, ...datos.ovitrampas, ...datos.focos]);
  const conBarrio = <T extends Vivienda>(lista: T[]) => lista.map((d) => ({ ...d, barrio_id: barrioDe.get(d._id)! }));
  const documentos: Record<Capa, { _id: string }[]> = {
    barrios: datos.barrios,
    viviendas: conBarrio(datos.viviendas),
    ovitrampas: conBarrio(datos.ovitrampas),
    focos: conBarrio(datos.focos),
  };

  for (const capa of CAPAS) {
    const coleccion = db.collection<{ _id: string }>(capa);
    await coleccion.bulkWrite(
      documentos[capa].map((d) => ({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } })),
    );
    await coleccion.deleteMany({ _id: { $nin: documentos[capa].map((d) => d._id) } });
  }
  // Sin intervenciones (la geobase de siempre) la colección queda vacía
  const intervenciones = datos.intervenciones ?? [];
  const coleccion = db.collection<Intervencion>('intervenciones');
  for (const i of intervenciones) await coleccion.replaceOne({ _id: i._id }, i, { upsert: true });
  await coleccion.deleteMany({ _id: { $nin: intervenciones.map((i) => i._id) } });
  return Object.fromEntries(CAPAS.map((c) => [c, documentos[c].length])) as Record<Capa, number>;
}
