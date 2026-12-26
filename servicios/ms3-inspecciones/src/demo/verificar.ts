/**
 * Comprueba que los números de demostración coinciden en todas las pantallas. Solo lee. Lo de otros
 * servicios se pide por su API, como el panel.
 */
import { JwtService } from '@nestjs/jwt';
import Redis from 'ioredis';
import { Collection, Db } from 'mongodb';
import { Inspeccion, Reporte, Trampa } from '../dominio';
import { STREAM_INSPECCIONES } from '../eventos/publicador';
import { Foco, Ovitrampa } from '../geolab/modelo';
import { AuditoriaService } from '../inspecciones/auditoria';
import { BaseDatos } from '../mongo/base-datos';
import { OFICIALES, Parroquia } from '../parroquias/carga';
import { ParroquiasService } from '../parroquias/parroquias.service';
import { aObjeto } from '../redis';
import { RevisionService } from '../reportes/revision.service';
import { semanaDe } from '../semana';
import { enJornada } from './calendario';
import { LOTE } from './lote';

const DIA_MS = 86_400_000;

export interface AlertaVista {
  regla: string;
  inspeccion_id: string;
  huevos?: number;
}
export interface FilaIndicador {
  zona_id: string;
  semana: string;
  ovitrampas_leidas: number;
  ovitrampas_positivas: number;
  huevos: number;
}
export interface OtrosServicios {
  alertas(): Promise<AlertaVista[]>;
  indicadores(desde: string, hasta: string): Promise<FilaIndicador[]>;
}
/** Consumidores de los que salen las alertas y los indicadores que se comparan. */
const CONSUMIDORES = ['epi-service', 'notification-service'];

/**
 * Espera a que las alertas y los indicadores estén al día. Preguntar antes no solo daría números a medias:
 * epi-service guarda en caché lo que responde y los dejaría así unos minutos.
 */
export async function esperarEventos(bd: BaseDatos, redis: Redis, limiteMs = 90_000): Promise<void> {
  const alDia = async () => {
    if (await bd.db.collection('inspecciones').countDocuments({ sincronizado: false }, { limit: 1 })) return false;
    for (const stream of [STREAM_INSPECCIONES, 'eventos:zonas']) {
      if (!(await redis.exists(stream))) continue;
      const [[ultimo] = []] = await redis.xrevrange(stream, '+', '-', 'COUNT', 1);
      for (const campos of (await redis.xinfo('GROUPS', stream)) as (string | number)[][]) {
        const g = aObjeto(campos.map(String));
        if (CONSUMIDORES.includes(g.name) && (g.pending !== '0' || (ultimo && g['last-delivered-id'] !== ultimo))) return false;
      }
    }
    return true;
  };
  for (const fin = Date.now() + limiteMs; !(await alDia()); ) {
    if (Date.now() > fin) throw new Error('Quedan eventos sin procesar: repite la comprobación en un minuto');
    await new Promise((listo) => setTimeout(listo, 1_000));
  }
}

export interface Control {
  nombre: string;
  ok: boolean;
  detalle: string;
}

/** Con un token corto de supervisión: son las mismas consultas de solo lectura que hace el panel. */
export function porApi(jwtSecret: string, env: Record<string, string | undefined> = process.env): OtrosServicios {
  const pedir = async (url: string) => {
    const token = new JwtService({ secret: jwtSecret }).sign({ sub: '0', rol: 'SUPERVISOR' }, { expiresIn: '2m' });
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}`);
    return res.json() as Promise<any>;
  };
  const ms4 = env.NOTIFICATION_SERVICE_URL || 'http://notification-service:3000';
  const ms5 = env.EPI_SERVICE_URL || 'http://epi-service:8080';
  return {
    async alertas() {
      const todas = new Map<string, AlertaVista>();
      for (let pagina = 1, total = 1; (pagina - 1) * 100 < total; pagina++) {
        const r = await pedir(`${ms4}/api/notificaciones?tamano=100&pagina=${pagina}`);
        total = r.total;
        for (const a of r.items) todas.set(a.id, a);
      }
      return [...todas.values()];
    },
    indicadores: async (desde, hasta) => (await pedir(`${ms5}/api/epi/indicadores?desde=${desde}&hasta=${hasta}`)).filas,
  };
}

const ejemplo = (malos: string[]) => (malos.length ? `${malos.length} no cuadran, por ejemplo ${malos.slice(0, 3).join('; ')}` : '');

export async function verificarDemo(bd: BaseDatos, otros: OtrosServicios, real = new Date()) {
  const db: Db = bd.db;
  const [todas, trampas, focos, ovitrampas, reportes, oficiales, resumen] = await Promise.all([
    db.collection<Inspeccion & { lote?: string }>('inspecciones').find({ tipo: 'OVITRAMPA' }).toArray(),
    db.collection<Trampa & { lote?: string }>('trampas').find().toArray(),
    bd.geolab.collection<Foco>('focos').find().toArray(),
    bd.geolab.collection<Ovitrampa>('ovitrampas').find().toArray(),
    db.collection<Reporte & { lote?: string }>('reportes_ciudadanos').find({ lote: LOTE }).toArray(),
    db.collection<Parroquia>(OFICIALES).find({}, { projection: { canton: 1 } }).toArray(),
    new ParroquiasService(bd).resumen({}),
  ]);
  const lote = todas.filter((i) => i.lote === LOTE);
  if (!lote.length) throw new Error('No hay datos de demostración que verificar');
  const nombre = new Map(trampas.map((t) => [t._id, t.nombre]));
  const deLote = trampas.filter((t) => t.lote === LOTE);
  const cantonDe = new Map(oficiales.map((p) => [p._id, p.canton]));
  const controles: Control[] = [];
  const control = (que: string, malos: string[], bien: string) => controles.push({ nombre: que, ok: !malos.length, detalle: ejemplo(malos) || bien });

  // Mapa: cada foco es una lectura con huevos, y al revés
  const clave = (n: string, fecha: Date, huevos: number) => `${n} ${fecha.toISOString()} ${huevos} huevos`;
  const positivas = lote.filter((i) => i.formulario.huevos > 0);
  const enLista = new Set(positivas.map((i) => clave(nombre.get(i.objeto_id)!, i.timestamp, i.formulario.huevos)));
  const enMapa = new Set(focos.map((f) => clave(f.ovitrampa_id, f.fecha, f.huevos)));
  control('Focos del mapa = lecturas con huevos', [...enLista].filter((k) => !enMapa.has(k)).concat([...enMapa].filter((k) => !enLista.has(k))), `${focos.length} focos`);
  const lecturas = new Map<string, number>();
  for (const i of lote) lecturas.set(nombre.get(i.objeto_id)!, (lecturas.get(nombre.get(i.objeto_id)!) ?? 0) + 1);
  control('Lecturas por ovitrampa en el mapa = lista', ovitrampas.filter((o) => o.lecturas !== (lecturas.get(o._id) ?? 0)).map((o) => o._id), `${ovitrampas.length} ovitrampas`);

  // Alertas: una por cada lectura con huevos
  const alertas = (await otros.alertas()).filter((a) => a.regla === 'OVITRAMPA_POSITIVA');
  const idsLote = new Set(lote.map((i) => i._id));
  const porInspeccion = new Map<string, AlertaVista[]>();
  for (const a of alertas) porInspeccion.set(a.inspeccion_id, [...(porInspeccion.get(a.inspeccion_id) ?? []), a]);
  const malas = positivas.filter((i) => {
    const suyas = porInspeccion.get(i._id) ?? [];
    return suyas.length !== 1 || suyas[0].huevos !== i.formulario.huevos;
  });
  const sobran = lote.filter((i) => !i.formulario.huevos && porInspeccion.has(i._id));
  control('Una alerta por lectura con huevos', [...malas, ...sobran].map((i) => `${nombre.get(i.objeto_id)} ${i.timestamp.toISOString()}`), `${positivas.length} alertas`);

  // Reportes semanales por zona (epi-service cuenta también lo hecho a mano)
  const fechas = lote.map((i) => i.timestamp.getTime());
  const [desde, hasta] = [semanaDe(new Date(Math.min(...fechas))), semanaDe(new Date(Math.max(...fechas)))];
  const grupos = new Map<string, { leidas: Set<string>; positivas: Set<string>; huevos: number }>();
  for (const i of todas) {
    if (i.timestamp < desde.desde || i.timestamp >= hasta.hasta) continue;
    const k = `${i.zona_id} ${semanaDe(i.timestamp).id}`;
    const g = grupos.get(k) ?? { leidas: new Set(), positivas: new Set(), huevos: 0 };
    grupos.set(k, g);
    g.leidas.add(i.objeto_id);
    if (i.formulario.huevos > 0) g.positivas.add(i.objeto_id);
    g.huevos += i.formulario.huevos;
  }
  const filas = new Map((await otros.indicadores(desde.id, hasta.id)).map((f) => [`${f.zona_id} ${f.semana}`, f]));
  const zonasLote = new Set(deLote.map((t) => t.zona_id));
  const distintas = [...new Set([...grupos.keys(), ...filas.keys()])].filter((k) => zonasLote.has(k.split(' ')[0])).filter((k) => {
    const [g, f] = [grupos.get(k), filas.get(k)];
    return (g?.leidas.size ?? 0) !== (f?.ovitrampas_leidas ?? 0) || (g?.positivas.size ?? 0) !== (f?.ovitrampas_positivas ?? 0)
      || (g?.huevos ?? 0) !== (f?.huevos ?? 0);
  });
  control('Indicadores semanales por zona = lista', distintas, `${desde.id} a ${hasta.id}`);

  // Parroquias: cada una dentro de su cantón, y las sumas sin repetir
  const cantonGeo = new Map(ovitrampas.map((o) => [o._id, o.canton]));
  control('Cada ovitrampa en una parroquia de su cantón', deLote.filter((t) => cantonDe.get(t.parroquia_id!) !== cantonGeo.get(t.nombre!)).map((t) => t.nombre!), `${deLote.length} ovitrampas`);
  const malSumadas = (['ovitrampas', 'inspecciones', 'huevos', 'positivas'] as const).flatMap((campo) => {
    const suma = (l: any[]) => l.reduce((s: number, x) => s + x[campo], 0);
    return [
      ...(suma(resumen.parroquias) === resumen.total[campo] && suma(resumen.cantones) === resumen.total[campo] ? [] : [`total de ${campo}`]),
      ...resumen.parroquias.filter((p) => suma(p.urbanas) > p[campo]).map((p) => `${campo} de ${p.etiqueta}`),
    ];
  });
  const total = resumen.total.inspecciones + resumen.sin_parroquia.inspecciones;
  if (total !== todas.length) malSumadas.push(`${total} inspecciones por parroquia y ${todas.length} en la lista`);
  control('Parroquias, cantones y provincia suman lo mismo', malSumadas, `${resumen.total.inspecciones} inspecciones, ${resumen.total.huevos} huevos`);

  // Reportes ciudadanos: el cantón anotado es donde cae el punto
  const fueraDeCanton: string[] = [];
  for (const r of reportes) {
    const p = await db.collection<Parroquia>(OFICIALES).findOne(
      { canton: r.canton, geometria: { $geoIntersects: { $geometry: r.ubicacion } } } as object, { projection: { _id: 1 } });
    if (!p) fueraDeCanton.push(r._id);
  }
  control('Reportes ciudadanos en el cantón que dicen', fueraDeCanton, `${reportes.length} reportes`);

  // Lo anulado por su autor queda guardado, pero fuera de las cuentas de Revisión y sin foto (también lo hecho a mano)
  const guardados = db.collection<Reporte>('reportes_ciudadanos');
  const [cuentas, todos, anulados] = await Promise.all([
    new RevisionService(bd, new AuditoriaService(bd), new ParroquiasService(bd)).resumen(real),
    guardados.countDocuments(),
    guardados.find({ 'revision.estado': 'ANULADO' }, { projection: { foto: 1 } }).toArray(),
  ]);
  const conArchivo = new Set((await db.collection('fotos_reportes.files').distinct('metadata.reporte_id')) as string[]);
  const malAnulados = anulados.filter((r) => r.foto || conArchivo.has(r._id)).map((r) => `${r._id} conserva la foto`);
  if (cuentas.total !== todos - anulados.length || cuentas.anulados !== anulados.length) {
    malAnulados.push(`${cuentas.total} en el resumen de Revisión y ${todos - anulados.length} sin anular`);
  }
  control('Los reportes anulados no cuentan', malAnulados, `${anulados.length} anulados`);

  control('Los 14 cantones tienen lecturas simuladas', [...new Set(oficiales.map((p) => p.canton))].filter((c) => !lote.some((i) => cantonGeo.get(nombre.get(i.objeto_id)!) === c)), '14 cantones');
  const instalada = new Map(deLote.map((t) => [t._id, t.instalada_en]));
  control('Visitas de lunes a viernes, de 08:00 a 16:30 y sin feriados', lote.filter((i) => !enJornada(i.timestamp)).map((i) => `${nombre.get(i.objeto_id)} ${i.timestamp.toISOString()}`), `${lote.length} visitas`);
  control('Ninguna visita antes de instalar la ovitrampa', lote.filter((i) => i.timestamp <= (instalada.get(i.objeto_id) ?? new Date(0))).map((i) => i._id), 'en orden');
  control('Nada en el futuro', [...lote.filter((i) => i.timestamp > real || i.recibido_en > real), ...reportes.filter((r) => r.creado_en > real)].map((x) => x._id), 'todo antes de ahora');
  control('Todo marcado como simulado', [...lote, ...deLote, ...reportes].filter((x) => !(x as { simulado?: boolean }).simulado).map((x) => x._id), 'sin excepciones');

  return {
    ok: controles.every((c) => c.ok),
    controles,
    /** Lo hecho a mano no es del lote: se cuenta aparte. */
    aparte: {
      inspecciones: todas.length - lote.length,
      alertas: alertas.filter((a) => !idsLote.has(a.inspeccion_id)).length,
      ovitrampas: trampas.length - deLote.length,
    },
  };
}

/** Qué borraría volver a sembrar, base por base. Solo lee. */
async function conSimuladas(inspecciones: Collection<Inspeccion>, a: AlertaVista): Promise<boolean> {
  const ultima = await inspecciones.findOne({ _id: a.inspeccion_id });
  if (!ultima) return false;
  const t = ultima.timestamp.getTime();
  return !!(await inspecciones.findOne({
    lote: LOTE, zona_id: ultima.zona_id, 'formulario.huevos': { $gt: 0 },
    timestamp: { $gt: new Date(t - 7 * DIA_MS), $lt: new Date(t + 7 * DIA_MS) },
  }));
}

export async function previaDemo(bd: BaseDatos, otros: OtrosServicios) {
  const n = (nombre: string) => bd.db.collection(nombre).countDocuments({ lote: LOTE });
  const fotos = (bucket: string) => bd.db.collection(`${bucket}.files`).countDocuments({ 'metadata.lote': LOTE });
  const geo = (nombre: string) => bd.geolab.collection(nombre).countDocuments();
  const ids = new Set((await bd.db.collection('inspecciones').distinct('_id', { lote: LOTE })) as unknown as string[]);
  const alertas = await otros.alertas();
  // notification-service marca como simulada la alerta de zona si alguna lectura de su ventana lo es, aunque la
  // última se haya hecho a mano; y olvida las lecturas positivas a los 30 días (índice TTL)
  const inspecciones = bd.db.collection<Inspeccion>('inspecciones');
  const deLote: AlertaVista[] = [];
  for (const a of alertas) {
    if (ids.has(a.inspeccion_id) || (a.regla === 'ZONA_REINCIDENTE' && (await conSimuladas(inspecciones, a)))) deLote.push(a);
  }
  const positivas = await inspecciones.countDocuments({
    lote: LOTE, 'formulario.huevos': { $gt: 0 }, timestamp: { $gt: new Date(Date.now() - 30 * DIA_MS) },
  });
  return {
    inspection_db: {
      inspecciones: ids.size, reportes: await n('reportes_ciudadanos'), fotos: (await fotos('fs')) + (await fotos('fotos_reportes')),
      auditoria: await n('auditoria'),
    },
    notification_db: { alertas: deLote.length, positivas },
    vectortrack_epi: { conteos: ids.size },
    vectortrack_geolab: {
      barrios: await geo('barrios'), ovitrampas: await geo('ovitrampas'), focos: await geo('focos'),
      viviendas: await geo('viviendas'), intervenciones: await geo('intervenciones'),
    },
    se_conserva: {
      ovitrampas: await bd.db.collection('trampas').countDocuments({ lote: { $ne: LOTE } }),
      inspecciones: await bd.db.collection('inspecciones').countDocuments({ lote: { $ne: LOTE } }),
      reportes: await bd.db.collection('reportes_ciudadanos').countDocuments({ lote: { $ne: LOTE } }),
      alertas: alertas.length - deLote.length,
    },
  };
}
