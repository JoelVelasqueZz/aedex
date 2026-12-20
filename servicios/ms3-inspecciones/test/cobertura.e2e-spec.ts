import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { restar, semanaDe } from '../src/semana';
import { bearer, eventualmente } from './entorno';
import { EntornoDerivado, crearEntornoDerivado } from './entorno-derivado';
import { publicarTag } from './eventos-tags';

jest.setTimeout(240_000);

const GPS = { lat: -3.2581, lng: -79.9554, precision: 8 };
const DIA = 86_400_000;

describe('cobertura semanal de ovitrampas (e2e)', () => {
  let entorno: EntornoDerivado;
  let app: INestApplication;
  const semana = semanaDe(new Date()).id;

  beforeAll(async () => {
    entorno = await crearEntornoDerivado();
    app = await entorno.iniciar();
  });
  afterAll(() => entorno?.cerrar());

  /** Cada registro posterior de la misma trampa necesita un timestamp de tag mayor. */
  let marca = Date.parse('2026-10-01T10:00:00.000Z');
  const tag = async (id: string, zona: string, extra: Record<string, string> = {}) => {
    const timestamp = new Date((marca += 1000)).toISOString();
    await publicarTag(entorno.redis, id, { zona_id: zona, timestamp, ...extra });
    await eventualmente(async () =>
      expect(await entorno.db.collection('trampas').findOne({ _id: id as never, actualizado_en: new Date(timestamp) })).not.toBeNull(),
    );
  };
  const trampas = async (zona: string, cuantas: number) => {
    const ids = Array.from({ length: cuantas }, () => randomUUID());
    for (const id of ids) await tag(id, zona);
    return ids;
  };
  const inspeccion = (objeto_id: string, extra: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    objeto_id,
    canal: 'MANUAL',
    timestamp: new Date().toISOString(),
    gps: GPS,
    formulario: { estado: 'CON_AGUA', huevos: 3 },
    ...extra,
  });
  const inspeccionar = (d: object) =>
    request(app.getHttpServer())
      .post('/api/inspecciones')
      .set('Authorization', bearer('TECNICO'))
      .field('datos', JSON.stringify(d));

  const consultar = async (s = semana, rol = 'SUPERVISOR') =>
    (await request(app.getHttpServer()).get(`/api/trampas/cobertura?semana=${s}`).set('Authorization', bearer(rol)).expect(200)).body;
  const zonaDe = async (zona: string, s = semana) =>
    (await consultar(s)).zonas.find((z: { zona_id: string }) => z.zona_id === zona);
  const esperar = (zona: string, esperado: object, s = semana) =>
    eventualmente(async () => expect(await zonaDe(zona, s)).toEqual({ zona_id: zona, ...esperado }));
  const cifras = (activas: number, visitadas: number) => ({
    activas,
    visitadas,
    pendientes: activas - visitadas,
    porcentaje: activas ? Math.round((visitadas / activas) * 1000) / 10 : null,
  });
  const clavesDe = (zona: string) => ({ activas: `activas:${zona}`, visitadas: `visitadas:${zona}:${semana}` });

  it('cuenta activas y visitadas por zona, sin duplicar con reenvíos ni segundas visitas', async () => {
    const [a, b] = await trampas('z-uno', 3);
    const primera = inspeccion(a);
    await inspeccionar(primera).expect(201);
    await inspeccionar(primera).expect(200);
    await inspeccionar(inspeccion(a)).expect(201);
    await inspeccionar(inspeccion(b)).expect(201);

    await esperar('z-uno', cifras(3, 2));
    const r = await consultar();
    expect(r).toMatchObject({ semana, calculado_con: 'redis' });
    expect(r.total).toEqual(cifras(3, 2));

    const k = clavesDe('z-uno');
    expect(await entorno.redis.scard(k.activas)).toBe(3);
    expect(await entorno.redis.scard(k.visitadas)).toBe(2);
    expect(await entorno.redis.ttl(k.activas)).toBe(-1);
    const ttl = await entorno.redis.ttl(k.visitadas);
    expect(ttl).toBeGreaterThan(34 * 86_400);
    expect(ttl).toBeLessThanOrEqual(35 * 86_400);
  });

  it('una baja o un cambio de zona sacan la ovitrampa, y la cobertura nunca pasa del 100 %', async () => {
    const [a, b, c] = await trampas('z-bajas', 3);
    await inspeccionar(inspeccion(a)).expect(201);
    await inspeccionar(inspeccion(b)).expect(201);
    await esperar('z-bajas', cifras(3, 2));

    await tag(a, 'z-bajas', { estado: 'RETIRADO' }); // visitada y dada de baja
    await esperar('z-bajas', cifras(2, 1));
    expect(await entorno.redis.sismember('activas:z-bajas', a)).toBe(0);

    await tag(c, 'z-destino'); // se muda
    await esperar('z-bajas', cifras(1, 1));
    await esperar('z-destino', cifras(1, 0));
    expect(await entorno.redis.sismember('activas:z-bajas', c)).toBe(0);
  });

  it('solo cuenta ovitrampas', async () => {
    const [ovi] = await trampas('z-tipos', 1);
    await tag(randomUUID(), 'z-tipos', { tipo: 'VIVIENDA' });
    await esperar('z-tipos', cifras(1, 0));
    await inspeccionar(inspeccion(ovi)).expect(201);
    await esperar('z-tipos', cifras(1, 1));
  });

  it('una inspección de la semana pasada cuenta en esa semana', async () => {
    const [a] = await trampas('z-pasada', 1);
    const anterior = restar(semanaDe(new Date()), 1);
    const timestamp = new Date(anterior.hasta.getTime() - 60_000).toISOString();
    await inspeccionar(inspeccion(a, { timestamp })).expect(Date.now() - Date.parse(timestamp) > 7 * DIA ? 422 : 201);
    await esperar('z-pasada', cifras(1, 1), anterior.id);
    await esperar('z-pasada', cifras(1, 0));
  });

  it('tras borrar las claves el resultado es igual', async () => {
    const [a] = await trampas('z-borrado', 2);
    await inspeccionar(inspeccion(a)).expect(201);
    await esperar('z-borrado', cifras(2, 1));
    const antes = await consultar();

    const k = clavesDe('z-borrado');
    await entorno.redis.del(k.activas, k.visitadas);
    expect(await consultar()).toEqual(antes);
    expect(await entorno.redis.scard(k.activas)).toBe(2);
    expect(await entorno.redis.scard(k.visitadas)).toBe(1);
  });

  it('un evento sobre una clave borrada no deja un set parcial', async () => {
    const [a, b] = await trampas('z-parcial', 3);
    await inspeccionar(inspeccion(a)).expect(201);
    await esperar('z-parcial', cifras(3, 1));
    const k = clavesDe('z-parcial');
    await entorno.redis.del(k.activas, k.visitadas);

    await inspeccionar(inspeccion(b)).expect(201);
    await eventualmente(async () => expect(await entorno.redis.scard(k.visitadas)).toBe(2));
    await trampas('z-parcial', 1);
    await eventualmente(async () => expect(await entorno.redis.scard(k.activas)).toBe(4));
  });

  it('con Redis caído la inspección entra y la cobertura sale de MongoDB; al reiniciar vuelve a Redis', async () => {
    const [a, b] = await trampas('z-caida', 2);
    await inspeccionar(inspeccion(a)).expect(201);
    await esperar('z-caida', cifras(2, 1));

    await entorno.apagarRedis();
    try {
      await inspeccionar(inspeccion(b)).expect(201);
      const inicio = Date.now();
      const r = await consultar();
      expect(Date.now() - inicio).toBeLessThan(10_000);
      expect(r.calculado_con).toBe('mongodb');
      expect(r.zonas).toContainEqual({ zona_id: 'z-caida', ...cifras(2, 2) });
      await request(app.getHttpServer())
        .post('/api/trampas/cobertura/reconstruir')
        .set('Authorization', bearer('ADMIN'))
        .expect(503);
    } finally {
      await entorno.reiniciarRedis();
    }
    await eventualmente(async () => {
      const r = await consultar();
      expect(r.calculado_con).toBe('redis');
      expect(r.zonas).toContainEqual({ zona_id: 'z-caida', ...cifras(2, 2) });
    });
    expect(await entorno.redis.scard(clavesDe('z-caida').visitadas)).toBe(2);
  });

  it('solo personal de campo consulta, solo ADMIN reconstruye, y el rango es de 5 semanas', async () => {
    const http = () => request(app.getHttpServer());
    await http().get('/api/trampas/cobertura').expect(401);
    await http().post('/api/trampas/cobertura/reconstruir').expect(401);
    await http().get('/api/trampas/cobertura').set('Authorization', bearer('CIUDADANO')).expect(403);
    for (const rol of ['SUPERVISOR', 'TECNICO', 'CIUDADANO']) {
      await http().post('/api/trampas/cobertura/reconstruir').set('Authorization', bearer(rol)).expect(403);
    }
    await http().post('/api/trampas/cobertura/reconstruir').set('Authorization', bearer('ADMIN')).expect(200);
    for (const rol of ['ADMIN', 'SUPERVISOR', 'TECNICO']) expect((await consultar(semana, rol)).semana).toBe(semana);

    const actual = semanaDe(new Date());
    await consultar(restar(actual, 4).id);
    for (const mala of [restar(actual, 5).id, restar(actual, -1).id, '2026-99', 'hoy']) {
      await http().get(`/api/trampas/cobertura?semana=${mala}`).set('Authorization', bearer('ADMIN')).expect(400);
    }
    const sin = await http().get('/api/trampas/cobertura').set('Authorization', bearer('ADMIN')).expect(200);
    expect(sin.body.semana).toBe(semana);
  });
});
