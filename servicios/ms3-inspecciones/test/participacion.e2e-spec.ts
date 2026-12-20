import { INestApplication } from '@nestjs/common';
import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { restar, semanaDe } from '../src/semana';
import { bearer, eventualmente } from './entorno';
import { EntornoDerivado, crearEntornoDerivado } from './entorno-derivado';

jest.setTimeout(240_000);

const CLAVE = 'clave-hmac-de-participacion-de-prueba-32b';
const IDS = ['987654321', '987654322', '987654323'];

describe('ciudadanos únicos que reportan (e2e)', () => {
  let entorno: EntornoDerivado;
  let app: INestApplication;
  const actual = semanaDe(new Date());
  const clave = (s = actual.id) => `activos:ciudadanos:${s}`;

  beforeAll(async () => {
    entorno = await crearEntornoDerivado();
    app = await entorno.iniciar({
      PARTICIPACION_HMAC_SECRET: CLAVE,
      REPORTES_LIMITE_USUARIO_DIA: '1000',
      REPORTES_LIMITE_IP_DIA: '1000',
    });
  });
  afterAll(() => entorno?.cerrar());

  const reportar = async (sub: string) => {
    const d = { id: randomUUID(), tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 } };
    await request(app.getHttpServer())
      .post('/api/inspecciones/reportes')
      .set('Authorization', bearer('CIUDADANO', sub))
      .field('datos', JSON.stringify(d))
      .expect(201);
    return d.id;
  };
  /** Un reporte de otra semana solo puede existir ya guardado: la API pone la fecha de hoy. */
  const sembrar = (usuario_id: string, creado_en: Date, simulado = true) =>
    entorno.db.collection('reportes_ciudadanos').insertOne({
      _id: randomUUID() as never,
      usuario_id,
      tipo_criadero: 'TANQUE',
      ubicacion: { type: 'Point', coordinates: [-79.955, -3.258] },
      simulado,
      creado_en,
    });
  const consultar = async (s = actual.id, servidor = app) =>
    (await request(servidor.getHttpServer())
      .get(`/api/inspecciones/participacion?semana=${s}`)
      .set('Authorization', bearer('SUPERVISOR'))
      .expect(200)).body;
  const reconstruir = () =>
    request(app.getHttpServer()).post('/api/inspecciones/participacion/reconstruir').set('Authorization', bearer('ADMIN'));

  it('cuenta personas, no reportes, con el id pasado por HMAC y TTL de un año', async () => {
    const comandos: string[][] = [];
    const monitor = await entorno.redis.monitor();
    monitor.on('monitor', (_t: string, args: string[]) => comandos.push(args));

    await reportar(IDS[0]);
    await reportar(IDS[0]);
    await reportar(IDS[1]);
    await eventualmente(async () => expect(await entorno.redis.pfcount(clave())).toBe(2));
    const r = await consultar();
    monitor.disconnect();

    expect(r).toMatchObject({ semana: actual.id, calculado_con: 'redis', aproximado: true, unicos: 2, origen: 'SIMULADO' });
    const deParticipacion = comandos.filter((c) => c.some((a) => a.startsWith('activos:')));
    expect(deParticipacion.length).toBeGreaterThan(0);
    for (const c of deParticipacion) for (const id of IDS) expect(c.join(' ')).not.toContain(id);
    const hmac = createHmac('sha256', CLAVE).update(IDS[0]).digest('hex');
    expect(deParticipacion.some((c) => c.includes(hmac))).toBe(true);

    const ttl = await entorno.redis.ttl(clave());
    expect(ttl).toBeGreaterThan(364 * 86_400);
    expect(ttl).toBeLessThanOrEqual(365 * 86_400);
  });

  it('une las últimas 4 semanas y compara con la anterior; reconstruido desde MongoDB es igual', async () => {
    const dentro = (n: number) => new Date(restar(actual, n).desde.getTime() + 3_600_000);
    await sembrar(IDS[0], dentro(1)); // repite persona
    await sembrar(IDS[2], dentro(1));
    await sembrar('555', dentro(3), false);
    await sembrar('666', dentro(4)); // fuera de la ventana
    await reconstruir().expect(200);

    const r = await consultar();
    expect(r).toMatchObject({
      unicos: 2,
      semana_anterior: { semana: restar(actual, 1).id, unicos: 2 },
      ultimas_4_semanas: 4,
      origen: 'MIXTO',
    });
    expect(await entorno.redis.ttl(`activos:ciudadanos:union:${actual.id}`)).toBeLessThanOrEqual(60);

    await entorno.redis.del(clave(), clave(restar(actual, 1).id), clave(restar(actual, 3).id));
    expect(await consultar()).toEqual(r);
  });

  it('un reporte sobre una clave borrada no deja un conteo parcial', async () => {
    await entorno.redis.del(clave());
    await reportar(IDS[2]);
    await eventualmente(async () => expect(await entorno.redis.pfcount(clave())).toBe(3));
  });

  it('borrar los reportes quita a la persona del conteo', async () => {
    await request(app.getHttpServer())
      .delete('/api/inspecciones/reportes/mios')
      .set('Authorization', bearer('CIUDADANO', IDS[2]))
      .expect(200);
    await eventualmente(async () => expect(await entorno.redis.pfcount(clave())).toBe(2));
    expect((await consultar()).semana_anterior.unicos).toBe(1);
  });

  it('con Redis caído cuenta desde MongoDB y al reiniciar vuelve a Redis', async () => {
    const antes = await consultar();
    await entorno.apagarRedis();
    try {
      const r = await consultar();
      expect(r).toEqual({ ...antes, calculado_con: 'mongodb', aproximado: false });
      await reconstruir().expect(503);
    } finally {
      await entorno.reiniciarRedis();
    }
    await eventualmente(async () => expect(await consultar()).toEqual(antes));
  });

  it('solo ADMIN y SUPERVISOR consultan y solo ADMIN reconstruye', async () => {
    const http = () => request(app.getHttpServer());
    await http().get('/api/inspecciones/participacion').expect(401);
    await http().post('/api/inspecciones/participacion/reconstruir').expect(401);
    for (const rol of ['TECNICO', 'CIUDADANO']) {
      await http().get('/api/inspecciones/participacion').set('Authorization', bearer(rol)).expect(403);
    }
    for (const rol of ['SUPERVISOR', 'TECNICO', 'CIUDADANO']) {
      await http().post('/api/inspecciones/participacion/reconstruir').set('Authorization', bearer(rol)).expect(403);
    }
    await http().get('/api/inspecciones/participacion').set('Authorization', bearer('ADMIN')).expect(200);
    for (const mala of [restar(actual, 5).id, '2026-99']) {
      await http().get(`/api/inspecciones/participacion?semana=${mala}`).set('Authorization', bearer('ADMIN')).expect(400);
    }
  });

  it('sin la clave HMAC no escribe en Redis y cuenta desde MongoDB; una clave corta no arranca', async () => {
    const sinClave = await entorno.iniciar({ PARTICIPACION_HMAC_SECRET: '' });
    const antes = await entorno.redis.keys('activos:*');
    await entorno.redis.del(...antes);
    const r = await consultar(actual.id, sinClave);
    expect(r).toMatchObject({ calculado_con: 'mongodb', aproximado: false, unicos: 2 });
    expect(await entorno.redis.keys('activos:*')).toEqual([]);
    await expect(entorno.iniciar({ PARTICIPACION_HMAC_SECRET: 'corta' })).rejects.toThrow(/PARTICIPACION_HMAC_SECRET/);
    process.env.PARTICIPACION_HMAC_SECRET = CLAVE;
  });
});
