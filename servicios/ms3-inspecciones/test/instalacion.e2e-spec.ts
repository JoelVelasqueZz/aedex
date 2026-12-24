import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Inspeccion, Trampa } from '../src/dominio';
import { Entorno, bearer, crearEntorno, eventualmente } from './entorno';
import { publicarTag } from './eventos-tags';
import { FIRMA_BUENA, tagFalso } from './tag-falso';

jest.setTimeout(240_000);

const INSTALADA = '2026-12-20T15:00:00.000Z';
const METRO = 1 / 111_195; // en grados de latitud
const punto = (lat: number, lng = -79.9554) => JSON.stringify({ type: 'Point', coordinates: [lng, lat] });

describe('ovitrampas instaladas por escaneo (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let tag: Awaited<ReturnType<typeof tagFalso>>;

  beforeAll(async () => {
    entorno = await crearEntorno();
    tag = await tagFalso();
    app = await entorno.iniciar({ TAG_SERVICE_URL: tag.url, REINTENTO_MS: '200' });
  });
  afterAll(async () => {
    await entorno?.cerrar();
    await tag?.cerrar();
  });

  const trampas = () => entorno.db.collection<Trampa>('trampas');
  const guardada = (id: string, cumple: (t: Trampa) => void = () => undefined) =>
    eventualmente(async () => {
      const t = await trampas().findOne({ _id: id });
      expect(t).not.toBeNull();
      cumple(t!);
      return t!;
    });
  const get = (url: string) => request(app.getHttpServer()).get(url).set('Authorization', bearer('TECNICO')).expect(200);
  const inspeccionar = (objeto_id: string, lat: number) => {
    const id = randomUUID();
    const r = request(app.getHttpServer()).post('/api/inspecciones').set('Authorization', bearer('TECNICO')).field('datos', JSON.stringify({
      id, objeto_id, firma: FIRMA_BUENA, canal: 'QR', timestamp: new Date().toISOString(), gps: { lat, lng: -79.9554, precision: 5 },
      formulario: { estado: 'CON_AGUA', huevos: 4 }, capturada_offline: false,
    }));
    return { id, r };
  };

  it('guarda cuándo se instaló y sale en el listado que usa el mapa', async () => {
    const id = randomUUID();
    await publicarTag(entorno.redis, id, { instalada_en: INSTALADA });
    expect((await guardada(id)).instalada_en).toEqual(new Date(INSTALADA));
    expect((await get('/api/trampas')).body.map((t: any) => t.objeto_id)).toContain(id);
  });

  it('un evento sin esa fecha sigue valiendo y no la inventa', async () => {
    const id = randomUUID();
    await publicarTag(entorno.redis, id);
    expect(await guardada(id)).not.toHaveProperty('instalada_en');
  });

  it('una fecha ilegible no se guarda: el evento termina en la DLQ', async () => {
    const id = randomUUID();
    await publicarTag(entorno.redis, id, { instalada_en: 'ayer' });
    await eventualmente(async () => {
      const dlq = await entorno.redis.xrange('eventos:tags:dlq', '-', '+');
      expect(dlq.some(([, campos]) => campos.includes(id))).toBe(true);
    });
    expect(await trampas().findOne({ _id: id })).toBeNull();
  });

  it('la base solo admite una fecha en instalada_en, y sigue admitiendo los documentos sin ella', async () => {
    const base = { tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z', ubicacion: JSON.parse(punto(-3.2)), actualizado_en: new Date() };
    const insertar = (extra: object) => trampas().insertOne({ _id: randomUUID(), ...base, ...extra } as any);
    await insertar({});
    await insertar({ instalada_en: new Date() });
    await expect(insertar({ instalada_en: INSTALADA })).rejects.toThrow(/validation/i);
  });

  it('ultimas-lecturas la incluye solo si existe', async () => {
    const [con, sin] = [randomUUID(), randomUUID()];
    await publicarTag(entorno.redis, con, { instalada_en: INSTALADA });
    await publicarTag(entorno.redis, sin);
    await guardada(con);
    await guardada(sin);
    const { body } = await get('/api/trampas/ultimas-lecturas');
    const de = (id: string) => body.find((t: any) => t.objeto_id === id);
    expect(de(con)).toMatchObject({ ultima_lectura: null, instalada_en: INSTALADA });
    expect(de(sin)).not.toHaveProperty('instalada_en');
  });

  it('reubicar mueve la geocerca y no toca las inspecciones guardadas', async () => {
    const id = randomUUID();
    const [antes, despues] = [-3.2581, -3.2481];
    await publicarTag(entorno.redis, id, { ubicacion: punto(antes), instalada_en: INSTALADA });
    await guardada(id);
    const primera = inspeccionar(id, antes);
    await primera.r.expect(201);
    const inspecciones = entorno.db.collection<Inspeccion>('inspecciones');
    // El publicador la marca como sincronizada poco después de guardarla: se compara desde ahí
    const original = await eventualmente(async () => {
      const guardadaYa = await inspecciones.findOne({ _id: primera.id });
      expect(guardadaYa).toMatchObject({ sincronizado: true });
      return guardadaYa;
    });

    await publicarTag(entorno.redis, id, {
      ubicacion: punto(despues), zona_id: 'z-norte', instalada_en: INSTALADA, timestamp: '2026-12-21T10:00:00.000Z',
    });
    await guardada(id, (t) => expect(t).toMatchObject({ zona_id: 'z-norte', instalada_en: new Date(INSTALADA) }));

    expect(await inspecciones.findOne({ _id: primera.id })).toEqual(original);
    await inspeccionar(id, antes).r.expect(422);
    await inspeccionar(id, despues + 31 * METRO).r.expect(422);
    await inspeccionar(id, despues + 29 * METRO).r.expect(201);
  });
});
