import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import request from 'supertest';
import { CANTONES, Trampa } from '../src/dominio';
import { ARCHIVO_OFICIALES, ARCHIVO_URBANAS, cargarParroquias, lugarDe } from '../src/parroquias/carga';
import { etiquetas } from '../src/parroquias/parroquias.service';
import { Entorno, bearer, crearEntorno, eventualmente } from './entorno';
import { publicarTag } from './eventos-tags';

jest.setTimeout(240_000);

const MACHALA = '070150';
const JAMBELI = '071252'; // rural, de Santa Rosa
const CENTRO: [number, number] = [-79.9554, -3.2581];
const punto = (coordinates: [number, number]) => ({ type: 'Point' as const, coordinates });
const caja = (x0: number, y0: number, x1: number, y1: number) => ({
  type: 'MultiPolygon', coordinates: [[[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]],
});
/** Urbanas inventadas para la prueba: así no depende de la capa de la Prefectura, que se puede quitar. */
const urbana = (codigo_cne: string, nombre: string, canton: string, parroquia_oficial: string, geometria: object, nota: string | null = null) =>
  ({ codigo_cne, nombre, canton, parroquia_oficial, geometria, geometria_mapa: geometria, nota });
const PRUEBA = {
  fuente: 'Prefectura de El Oro', licencia: 'No declarada por la fuente',
  parroquias: [
    urbana('350', 'Machala', 'Machala', MACHALA, caja(-79.96, -3.262, -79.95, -3.254)),
    urbana('351', 'Jambelí', 'Machala', MACHALA, caja(-79.95, -3.262, -79.94, -3.254)),
    urbana('6900', 'Balneario Jambelí', 'Santa Rosa', JAMBELI, caja(-80.04, -3.263, -80.03, -3.253), 'Está en la isla'),
  ],
};

describe('parroquias (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let carpeta: string;
  const ids = { centro: randomUUID(), este: randomUUID(), sinUrbana: randomUUID(), isla: randomUUID(), fuera: randomUUID() };
  const SITIOS: Record<keyof typeof ids, [number, number]> = {
    centro: CENTRO, este: [-79.945, -3.258], sinUrbana: [-79.97, -3.28], isla: [-80.035, -3.258], fuera: [-79.9, -2.19],
  };

  const get = (ruta: string, rol = 'SUPERVISOR') => request(app.getHttpServer()).get(ruta).set('Authorization', bearer(rol));
  const trampa = (id: string) => entorno.db.collection<Trampa>('trampas').findOne({ _id: id });
  const inspeccion = (objeto_id: string, huevos: number, dia: string) => ({
    _id: randomUUID(), objeto_id, tipo: 'OVITRAMPA', zona_id: 'z-centro', tecnico_id: 7, canal: 'QR',
    timestamp: new Date(dia), gps: punto(CENTRO), validacion: { firma_ok: true, manual: false, en_geocerca: true },
    formulario: { estado: 'CON_AGUA', huevos }, fotos: [], sincronizado: true, capturada_offline: false, recibido_en: new Date(dia),
  });
  const reporte = (coordinates: [number, number], extra: object = {}) => ({
    _id: randomUUID(), usuario_id: '9', tipo_criadero: 'LLANTA', ubicacion: punto(coordinates), simulado: true, creado_en: new Date(), ...extra,
  });

  beforeAll(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'parroquias-'));
    copyFileSync(join('datos', ARCHIVO_OFICIALES), join(carpeta, ARCHIVO_OFICIALES));
    mkdirSync(join(carpeta, 'urbanas-prefectura'));
    writeFileSync(join(carpeta, ARCHIVO_URBANAS), gzipSync(JSON.stringify(PRUEBA)));
    entorno = await crearEntorno();
    app = await entorno.iniciar({ PARROQUIAS_DIR: carpeta, PARROQUIAS_URBANAS: 'si' });
    for (const [sitio, id] of Object.entries(ids)) {
      await publicarTag(entorno.redis, id, { ubicacion: JSON.stringify(punto(SITIOS[sitio as keyof typeof ids])) });
    }
    await eventualmente(async () => expect(await entorno.db.collection('trampas').countDocuments()).toBe(5));
    await entorno.db.collection<any>('inspecciones').insertMany([
      inspeccion(ids.centro, 10, '2026-12-01T15:00:00Z'), inspeccion(ids.centro, 0, '2026-12-08T15:00:00Z'),
      inspeccion(ids.este, 5, '2026-12-08T15:00:00Z'), inspeccion(ids.sinUrbana, 0, '2026-12-08T15:00:00Z'),
      inspeccion(ids.isla, 7, '2026-12-08T15:00:00Z'), inspeccion(ids.fuera, 1, '2026-12-08T15:00:00Z'),
    ]);
  });
  afterAll(async () => {
    delete process.env.PARROQUIAS_DIR;
    delete process.env.PARROQUIAS_URBANAS;
    await entorno?.cerrar();
    if (carpeta) rmSync(carpeta, { recursive: true, force: true });
  });

  it('carga las 64 oficiales, en los 14 cantones, con su fuente', async () => {
    const { body } = await get('/api/parroquias').expect(200);
    expect(body.parroquias).toHaveLength(64);
    expect([...new Set(body.parroquias.map((p: any) => p.canton))].sort()).toEqual([...CANTONES].sort());
    expect(body.parroquias.filter((p: any) => p.cabecera)).toHaveLength(14);
    expect(body.fuentes.oficiales).toMatchObject({ licencia: expect.stringContaining('CC BY 4.0'), edicion: expect.any(String) });
    expect(body.fuentes.urbanas).toEqual({ fuente: 'Prefectura de El Oro', licencia: 'No declarada por la fuente' });
    expect(body.parroquias.find((p: any) => p.canton === 'Portovelo' && p.nombre.startsWith('Curtin')).nombre).toBe('Curtincapa');
  });

  it('asigna cada ovitrampa con $geoIntersects; la urbana detalla a su oficial', async () => {
    const lugares = Object.fromEntries(await Promise.all(Object.entries(ids).map(async ([k, id]) => {
      const t = await trampa(id);
      return [k, [t?.parroquia_id, t?.urbana_id]];
    })));
    expect(lugares).toEqual({
      centro: [MACHALA, 'u350'], este: [MACHALA, 'u351'], sinUrbana: [MACHALA, undefined], isla: [JAMBELI, 'u6900'], fuera: [undefined, undefined],
    });
  });

  it('si la ovitrampa se mueve, cambia de parroquia y no arrastra la urbana', async () => {
    const id = randomUUID();
    await publicarTag(entorno.redis, id, { estado: 'RETIRADO', timestamp: '2026-10-02T00:00:00.000Z' });
    await eventualmente(async () => expect((await trampa(id))?.urbana_id).toBe('u350'));
    await publicarTag(entorno.redis, id, { estado: 'RETIRADO', ubicacion: JSON.stringify(punto(SITIOS.sinUrbana)), timestamp: '2026-10-03T00:00:00.000Z' });
    await eventualmente(async () => expect((await trampa(id))?.urbana_id).toBeUndefined());
    expect((await trampa(id))?.parroquia_id).toBe(MACHALA);
  });

  it('nada se suma dos veces: provincia = cantones = oficiales, y las urbanas quedan dentro', async () => {
    const { body } = await get('/api/parroquias/resumen').expect(200);
    const suma = (l: any[], campo: string) => l.reduce((s, x) => s + x[campo], 0);
    for (const campo of ['ovitrampas', 'leidas', 'positivas', 'inspecciones', 'huevos']) {
      expect(suma(body.parroquias, campo)).toBe(body.total[campo]);
      expect(suma(body.cantones, campo)).toBe(body.total[campo]);
      for (const p of body.parroquias) expect(suma(p.urbanas, campo)).toBeLessThanOrEqual(p[campo]);
    }
    expect(body.total).toEqual({ ovitrampas: 4, leidas: 4, positivas: 3, inspecciones: 5, huevos: 22 });
    expect(body.sin_parroquia).toMatchObject({ ovitrampas: 1, huevos: 1 });
    const machala = body.parroquias.find((p: any) => p.codigo === MACHALA);
    expect(machala).toMatchObject({ ovitrampas: 3, huevos: 15 });
    expect(machala.urbanas.map((u: any) => [u.codigo, u.ovitrampas, u.huevos])).toEqual([['u350', 1, 10], ['u351', 1, 5]]);
  });

  it('Balneario Jambelí se detalla como urbana, pero sus datos cuentan en la Jambelí oficial', async () => {
    const { body } = await get('/api/parroquias/resumen').expect(200);
    const jambeli = body.parroquias.find((p: any) => p.codigo === JAMBELI);
    expect(jambeli).toMatchObject({ canton: 'Santa Rosa', ovitrampas: 1, huevos: 7 });
    expect(jambeli.urbanas).toEqual([expect.objectContaining({ codigo: 'u6900', etiqueta: 'Balneario Jambelí', huevos: 7 })]);
    expect(body.parroquias.find((p: any) => p.codigo === '071250')).toMatchObject({ ovitrampas: 0, huevos: 0, urbanas: [] });
  });

  it('el resumen respeta el periodo', async () => {
    const { body } = await get('/api/parroquias/resumen?desde=2026-12-06T05:00:00Z&hasta=2026-12-13T05:00:00Z').expect(200);
    expect(body.total).toEqual({ ovitrampas: 4, leidas: 4, positivas: 2, inspecciones: 4, huevos: 12 });
    await get('/api/parroquias/resumen?desde=2026-12-13&hasta=2026-12-06').expect(400);
  });

  it('los nombres repetidos llevan su cantón', async () => {
    const { body } = await get('/api/parroquias').expect(200);
    const todas = body.parroquias.flatMap((p: any) => [p, ...p.urbanas]);
    const rotulos = todas.map((p: any) => p.etiqueta);
    expect(new Set(rotulos).size).toBe(rotulos.length);
    expect(rotulos).toEqual(expect.arrayContaining(['Bellamaría (Balsas)', 'Bellamaría (Santa Rosa)', 'Jambelí (Machala)', 'Jambelí (Santa Rosa)']));
    expect(rotulos).toEqual(expect.arrayContaining(['Machala (cabecera)', 'Machala (urbana)', 'Curtincapa']));
    expect(etiquetas([{ _id: '070150', nombre: 'Machala', canton: 'Machala' }]).get('070150')).toBe('Machala');
  });

  it('el GeoJSON separa las dos capas', async () => {
    const { body } = await get('/api/parroquias/geojson', 'TECNICO').expect(200);
    const capas = body.features.map((f: any) => f.properties.capa);
    expect([capas.filter((c: string) => c === 'oficial').length, capas.filter((c: string) => c === 'urbana').length]).toEqual([64, 3]);
    expect(body.features.at(-1)).toMatchObject({ id: 'u6900', properties: { capa: 'urbana', parroquia: JAMBELI, canton: 'Santa Rosa' } });
  });

  it('filtra ovitrampas e inspecciones por parroquia oficial o urbana', async () => {
    const trampas = async (p: string) => (await get(`/api/trampas?parroquia=${p}`).expect(200)).body.map((t: any) => t.objeto_id).sort();
    expect(await trampas(MACHALA)).toEqual([ids.centro, ids.este, ids.sinUrbana].sort());
    expect(await trampas('u350')).toEqual([ids.centro]);
    expect(await trampas('070151')).toEqual([]);
    const lecturas = await get(`/api/inspecciones?parroquia=${MACHALA}&tamano=2`).expect(200);
    expect([lecturas.headers['x-total-count'], lecturas.body.length]).toEqual(['4', 2]);
    expect((await get(`/api/inspecciones?parroquia=u351&objeto_id=${ids.centro}`).expect(200)).body).toEqual([]);
    for (const mala of ['machala', '090150', 'u', '{$ne:1}']) await get(`/api/trampas?parroquia=${encodeURIComponent(mala)}`).expect(400);
  });

  it('filtra los reportes con $geoWithin, sin los de ubicación aproximada', async () => {
    const dentro = reporte([-79.955, -3.258]);
    const isla = reporte([-80.035, -3.258]);
    await entorno.db.collection<any>('reportes_ciudadanos').insertMany([dentro, isla, reporte([-79.955, -3.258], { ubicacion_aproximada: true })]);
    const de = async (p: string) => (await get(`/api/inspecciones/revision?parroquia=${p}`).expect(200)).body.items.map((r: any) => r.id);
    expect(await de(MACHALA)).toEqual([dentro._id]);
    expect(await de('u350')).toEqual([dentro._id]);
    expect(await de(JAMBELI)).toEqual([isla._id]);
    await get('/api/inspecciones/revision?parroquia=079999').expect(404);
  });

  it('las consultas geográficas usan el índice 2dsphere', async () => {
    const etapas = (plan: any): string[] => [plan.stage, ...(plan.inputStage ? etapas(plan.inputStage) : []), ...(plan.inputStages ?? []).flatMap(etapas)];
    const plan = async (coleccion: string, filtro: object) => {
      const { queryPlanner } = await entorno.db.collection(coleccion).find(filtro).explain('queryPlanner') as any;
      return etapas(queryPlanner.winningPlan.queryPlan ?? queryPlanner.winningPlan);
    };
    const machala = await entorno.db.collection<any>('parroquias').findOne({ _id: MACHALA });
    for (const p of [
      await plan('parroquias', { geometria: { $geoIntersects: { $geometry: punto(CENTRO) } } }),
      await plan('reportes_ciudadanos', { ubicacion: { $geoWithin: { $geometry: machala!.geometria } } }),
    ]) {
      expect(p).toContain('IXSCAN');
      expect(p).not.toContain('COLLSCAN');
    }
  });

  it('solo personal; los conteos, solo supervisión', async () => {
    await request(app.getHttpServer()).get('/api/parroquias').expect(401);
    for (const ruta of ['', '/geojson', '/resumen']) await get(`/api/parroquias${ruta}`, 'CIUDADANO').expect(403);
    await get('/api/parroquias', 'TECNICO').expect(200);
    await get('/api/parroquias/resumen', 'TECNICO').expect(403);
  });

  it('volver a arrancar no reescribe nada', async () => {
    const antes = await entorno.db.collection('trampas').find().sort({ _id: 1 }).toArray();
    await cargarParroquias(entorno.db, carpeta, true);
    expect(await entorno.db.collection('trampas').find().sort({ _id: 1 }).toArray()).toEqual(antes);
  });

  // Deja la base sin urbanas: va al final
  it('sin la carpeta de urbanas, o apagadas, todo sigue con las 64 oficiales y los mismos totales', async () => {
    const con = (await get('/api/parroquias/resumen').expect(200)).body;
    await cargarParroquias(entorno.db, carpeta, false);
    expect(await entorno.db.collection('parroquias_urbanas').countDocuments()).toBe(0);
    await cargarParroquias(entorno.db, carpeta, true);
    expect(await entorno.db.collection('parroquias_urbanas').countDocuments()).toBe(3);

    rmSync(join(carpeta, 'urbanas-prefectura'), { recursive: true });
    app = await entorno.iniciar();
    const lista = (await get('/api/parroquias').expect(200)).body;
    expect([lista.parroquias.length, lista.fuentes.urbanas]).toEqual([64, null]);
    expect(lista.parroquias.every((p: any) => !p.urbanas.length)).toBe(true);
    expect((await get('/api/parroquias/geojson').expect(200)).body.features).toHaveLength(64);
    const sin = (await get('/api/parroquias/resumen').expect(200)).body;
    expect([sin.total, sin.cantones, sin.sin_parroquia]).toEqual([con.total, con.cantones, con.sin_parroquia]);
    expect(await entorno.db.collection('trampas').countDocuments({ urbana_id: { $exists: true } })).toBe(0);
    expect((await get('/api/trampas?parroquia=u350').expect(200)).body).toEqual([]);
    expect((await get(`/api/trampas?parroquia=${MACHALA}`).expect(200)).body).toHaveLength(3);
    await get('/api/inspecciones/revision?parroquia=u350').expect(404);
  });

  (existsSync(join('datos', ARCHIVO_URBANAS)) ? it : it.skip)('la capa real de la Prefectura: 26 urbanas, cada una dentro de su oficial', async () => {
    expect(await cargarParroquias(entorno.db, 'datos', true)).toEqual({ oficiales: 64, urbanas: 26 });
    expect(await lugarDe(entorno.db, punto(CENTRO))).toEqual({ parroquia_id: MACHALA, urbana_id: expect.stringMatching(/^u\d+$/) });
    const balneario = await entorno.db.collection<any>('parroquias_urbanas').findOne({ nombre: 'Balneario Jambelí' });
    expect(balneario).toMatchObject({ canton: 'Santa Rosa', parroquia_id: JAMBELI, nota: expect.any(String) });
  });
});
