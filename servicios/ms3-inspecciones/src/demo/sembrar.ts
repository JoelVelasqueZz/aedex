/**
 * Siembra y borrado de los datos de demostración en las bases de inspection-service.
 *
 * Las inspecciones se insertan directo porque la API rechaza lo que tenga más de
 * MAX_DIAS_OFFLINE días y no admite la marca de simulado. Antes se aplican las mismas
 * comprobaciones: firma contra tag-service, trampa activa, geocerca con la consulta del
 * servicio y hora no futura. Nacen con `sincronizado: false` y el servicio en marcha publica
 * su evento como siempre.
 */
import Redis from 'ioredis';
import { Db, GridFSBucket, ObjectId } from 'mongodb';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Config } from '../config';
import { Inspeccion, Punto, Reporte, Trampa } from '../dominio';
import { STREAM_INSPECCIONES } from '../eventos/publicador';
import { sembrarGeolab } from '../geolab/semilla';
import { VerificadorEtiquetas } from '../inspecciones/verificador';
import { BaseDatos } from '../mongo/base-datos';
import { OFICIALES, Parroquia, lugarDe } from '../parroquias/carga';
import { TrampasService } from '../trampas/trampas';
import { cargarFotos } from './fotos';
import { PERSONAS } from './calendario';
import { Entradas, leerEntradas } from './entradas';
import { Manifiesto, generar, huellaDe } from './generador';
import { geobaseDemo } from './geobase';
import { LOTE } from './lote';
import { RespuestaPronostico, semanasDemo, serieDe } from './pronostico';

export { LOTE };

export interface Dependencias {
  bd: BaseDatos;
  redis: Redis;
  config: Config;
  trampas: TrampasService;
  verificador: VerificadorEtiquetas;
}

export interface Peticion {
  manifiesto: Manifiesto;
  /** Bearer del técnico de demostración, para verificar las firmas. */
  autorizacion: string;
  tecnico: number;
  ahora: Date;
  carpetaFotos: string;
  pronostico: () => Promise<RespuestaPronostico>;
  /** Pronóstico y lluvia guardados: sustituyen a `pronostico`. */
  entradas?: Entradas;
  /**
   * Id de la cuenta de cada persona inventada (scripts/cuentas-demo.ps1). Con ella las lecturas, los
   * reportes y las revisiones son de cuentas reales y no se admite ningún marcador entre las fotos.
   */
  personas?: Record<string, number>;
}

const BUCKETS = ['fs', 'fotos_reportes'];
/** Estructuras de Redis derivadas de estas colecciones; se rehacen solas al leer. */
const DERIVADAS = ['activas:*', 'visitadas:*', 'activos:ciudadanos:*'];

export async function sembrarDemo(deps: Dependencias, p: Peticion) {
  const { bd, trampas, verificador, config } = deps;
  const { manifiesto, ahora } = p;
  if (manifiesto.lote !== LOTE) throw new Error('El manifiesto no es del lote de demostración');

  // Todo lo que puede fallar va antes de tocar nada
  if (ahora.getTime() > Date.now() + 60_000) throw new Error('No se siembra con una fecha futura: el panel y la app usan el reloj real');
  const semanas = semanasDemo(ahora);
  const { serie, lluvia, avisos } = p.entradas
    ? { ...leerEntradas(p.entradas, ahora), avisos: p.entradas.avisos }
    : { ...serieDe(await p.pronostico(), semanas), lluvia: undefined };
  const fotos = await cargarFotos(p.carpetaFotos);
  const { personas } = p;
  if (personas) {
    const sinCuenta = PERSONAS.filter((c) => !Number.isSafeInteger(personas[c]) || personas[c] <= 0);
    if (sinCuenta.length) throw new Error(`Faltan cuentas de demostración: ${sinCuenta.join(', ')}`);
    if (fotos.faltan.length) throw new Error(`Faltan fotos en datos-demo/fotos (${fotos.faltan.join('; ')}): no se borró ni se sembró nada`);
  }
  /** Sin cuentas creadas se guarda la clave inventada, como siempre. */
  const cuenta = (clave: string) => (personas ? String(personas[clave]) : clave);
  for (const t of manifiesto.trampas) {
    if (!(await verificador.esValida(t.objeto_id, t.firma, p.autorizacion))) {
      throw new Error(`La firma de ${t.nombre} no es válida en tag-service`);
    }
  }
  const datos = generar({ manifiesto, pronostico: serie, lluvia, ahora, tecnicoDemo: p.tecnico });
  const { lecturas, reportes, intervenciones } = datos;
  if (lecturas.some((l) => l.recibido_en > new Date(ahora.getTime() + 60_000))) {
    throw new Error('El generador produjo una hora futura');
  }

  await borrarOperacion(deps);
  const coleccionTrampas = bd.db.collection<Trampa>('trampas');
  const idsTrampas = manifiesto.trampas.map((t) => t.objeto_id);
  await coleccionTrampas.deleteMany({ lote: LOTE, _id: { $nin: idsTrampas } } as object);
  for (const t of manifiesto.trampas) {
    const ubicacion: Punto = { type: 'Point', coordinates: [t.lng, t.lat] };
    await coleccionTrampas.replaceOne(
      { _id: t.objeto_id },
      {
        nombre: t.nombre,
        tipo: 'OVITRAMPA',
        estado: 'ACTIVO',
        zona_id: t.zona_id,
        ubicacion,
        ...(await lugarDe(bd.db, ubicacion)),
        ...(t.instalada_en && { instalada_en: new Date(t.instalada_en) }),
        actualizado_en: new Date(t.actualizado_en),
        simulado: true,
        lote: LOTE,
      } as Omit<Trampa, '_id'>,
      { upsert: true },
    );
  }

  const inspecciones: Inspeccion[] = [];
  for (const l of lecturas) {
    const distancia = await trampas.distancia(l.trampa.objeto_id, l.lng, l.lat);
    if (distancia > config.geocercaMetros) throw new Error(`Lectura de ${l.trampa.nombre} fuera de la geocerca`);
    const ids: ObjectId[] = [];
    if (l.foto !== undefined) {
      ids.push(await subir(bd.db, 'fs', `${l.id}.jpeg`, fotos.de('inspeccion-ovitrampa', l.foto), { inspeccion_id: l.id }));
    }
    inspecciones.push({
      _id: l.id,
      objeto_id: l.trampa.objeto_id,
      tipo: 'OVITRAMPA',
      zona_id: l.trampa.zona_id,
      tecnico_id: personas ? personas[l.tecnico] : l.tecnico_id,
      canal: 'QR',
      timestamp: l.timestamp,
      gps: { type: 'Point', coordinates: [l.lng, l.lat] },
      validacion: {
        firma_ok: true,
        manual: false,
        en_geocerca: true,
        distancia_m: Math.round(distancia * 10) / 10,
        precision_gps_m: l.precision,
      },
      formulario: { estado: l.estado, huevos: l.huevos },
      fotos: ids,
      sincronizado: false,
      capturada_offline: l.recibido_en > l.timestamp,
      recibido_en: l.recibido_en,
      simulado: true,
      lote: LOTE,
    } as Inspeccion);
  }

  const documentos: Reporte[] = [];
  const cantonDe = new Map((await bd.db.collection<Parroquia>(OFICIALES).find({}, { projection: { canton: 1 } }).toArray()).map((o) => [o._id, o.canton]));
  for (const r of reportes) {
    // El cantón sale de los límites oficiales; junto a la frontera el punto puede caer fuera y se usa el de la ovitrampa
    const candidatos: Punto[] = [[r.lng, r.lat], r.respaldo].map(([lng, lat]) => ({ type: 'Point', coordinates: [lng, lat] }));
    let [ubicacion, canton] = [candidatos[0], r.canton];
    for (const c of candidatos) {
      const { parroquia_id } = await lugarDe(bd.db, c);
      if (!parroquia_id) continue;
      [ubicacion, canton] = [c, cantonDe.get(parroquia_id)!];
      break;
    }
    let foto: ObjectId | undefined;
    if (r.foto !== undefined) {
      const prefijo = `reporte-${r.tipo_criadero.toLowerCase().replaceAll('_', '-')}`;
      foto = await subir(bd.db, 'fotos_reportes', `${r.id}.jpeg`, fotos.de(prefijo, r.foto), { reporte_id: r.id });
    }
    documentos.push({
      _id: r.id,
      usuario_id: cuenta(r.usuario_id),
      tipo_criadero: r.tipo_criadero,
      ubicacion,
      canton,
      ...(foto && { foto }),
      ...(r.revision && {
        revision: {
          ...r.revision,
          revisor_id: cuenta(r.revision.revisor_id!),
          historial: r.revision.historial.map((h) => ({ ...h, revisor_id: cuenta(h.revisor_id!) })),
        },
      }),
      simulado: true,
      creado_en: r.creado_en,
      lote: LOTE,
    } as Reporte);
  }

  // Antes que las inspecciones nuevas: quien las consume borra primero el lote anterior
  await avisarBorrado(deps);
  // En orden de fecha, como habrían llegado desde el campo
  inspecciones.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  await bd.db.collection<Inspeccion>('inspecciones').insertMany(inspecciones);
  await bd.db.collection<Reporte>('reportes_ciudadanos').insertMany(documentos);
  await bd.db.collection('auditoria').insertOne({
    creado_en: ahora,
    accion: 'demo.sembrado',
    lote: LOTE,
    detalle: { inspecciones: inspecciones.length, reportes: documentos.length },
  });
  await sembrarGeolab(bd.geolab, geobaseDemo(manifiesto, lecturas, intervenciones));
  await quitarDerivadas(deps.redis);

  return {
    semanas: serie.map((s) => ({ semana: s.semana.id, nivel: s.nivel, casos: s.casos })),
    trampas: manifiesto.trampas.length,
    inspecciones: inspecciones.length,
    reportes: documentos.length,
    intervenciones: intervenciones.length,
    huella: huellaDe(datos),
    avisos: [...avisos, ...fotos.avisos],
  };
}

export async function borrarDemo(deps: Dependencias) {
  const { bd } = deps;
  const borrado = await borrarOperacion(deps);
  const { deletedCount: trampas } = await bd.db.collection('trampas').deleteMany({ lote: LOTE });
  await avisarBorrado(deps);
  // La geobase vuelve a ser la de Machala
  await sembrarGeolab(bd.geolab);
  await quitarDerivadas(deps.redis);
  return { ...borrado, trampas };
}

export async function estadoDemo(bd: BaseDatos) {
  const inspecciones = bd.db.collection('inspecciones');
  const deDemo = (await bd.db.collection('trampas').distinct('_id', { lote: LOTE })) as unknown as string[];
  return {
    trampas: deDemo.length,
    inspecciones: await inspecciones.countDocuments({ lote: LOTE }),
    reportes: await bd.db.collection('reportes_ciudadanos').countDocuments({ lote: LOTE }),
    /** Hechas a mano sobre una ovitrampa de demostración: no llevan la marca y no se borran. */
    ajenas: await inspecciones.countDocuments({ objeto_id: { $in: deDemo }, lote: { $ne: LOTE } }),
  };
}

/** Inspecciones, reportes, auditoría y fotos del lote. */
async function borrarOperacion({ bd }: Dependencias) {
  const { deletedCount: inspecciones } = await bd.db.collection('inspecciones').deleteMany({ lote: LOTE });
  const { deletedCount: reportes } = await bd.db.collection('reportes_ciudadanos').deleteMany({ lote: LOTE });
  await bd.db.collection('auditoria').deleteMany({ lote: LOTE });
  let fotos = 0;
  for (const bucketName of BUCKETS) {
    const bucket = new GridFSBucket(bd.db, { bucketName });
    for (const { _id } of await bucket.find({ 'metadata.lote': LOTE }).toArray()) {
      await bucket.delete(_id);
      fotos++;
    }
  }
  return { inspecciones, reportes, fotos };
}

async function avisarBorrado({ redis }: Dependencias): Promise<void> {
  await redis.xadd(
    STREAM_INSPECCIONES, 'MAXLEN', '~', '10000', '*',
    'evento', 'demo.borrado', 'lote', LOTE, 'timestamp', new Date().toISOString(),
  );
}

async function quitarDerivadas(redis: Redis): Promise<void> {
  for (const patron of DERIVADAS) {
    let cursor = '0';
    do {
      const [siguiente, claves] = await redis.scan(cursor, 'MATCH', patron, 'COUNT', 500);
      cursor = siguiente;
      if (claves.length) await redis.unlink(...claves);
    } while (cursor !== '0');
  }
}

async function subir(db: Db, bucketName: string, nombre: string, bytes: Buffer, extra: object): Promise<ObjectId> {
  const destino = new GridFSBucket(db, { bucketName }).openUploadStream(nombre, {
    metadata: { ...extra, contentType: 'image/jpeg', simulado: true, lote: LOTE },
  });
  await pipeline(Readable.from([bytes]), destino);
  return destino.id;
}
