import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Trampa } from '../src/dominio';
import { Entorno, bearer, crearEntorno, eventualmente } from './entorno';
import { publicarTag } from './eventos-tags';

jest.setTimeout(240_000);

describe('copia de lectura de trampas (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  const previa = randomUUID(); // publicada antes de que arranque el servicio

  beforeAll(async () => {
    entorno = await crearEntorno();
    await publicarTag(entorno.redis, previa);
    app = await entorno.iniciar({ REINTENTO_MS: '200' });
  });
  afterAll(() => entorno?.cerrar());

  const trampas = () => entorno.db.collection<Trampa>('trampas');
  const pendientes = async () => Number((await entorno.redis.xpending('eventos:tags', 'inspection-service'))[0]);
  const get = (url: string, rol = 'TECNICO') => request(app.getHttpServer()).get(url).set('Authorization', bearer(rol));
  const guardada = (id: string) =>
    eventualmente(async () => {
      const t = await trampas().findOne({ _id: id });
      expect(t).not.toBeNull();
      expect(await pendientes()).toBe(0);
      return t!;
    });

  it('consume lo publicado antes de arrancar y confirma con XACK', async () => {
    expect(await guardada(previa)).toMatchObject({
      tipo: 'OVITRAMPA',
      estado: 'ACTIVO',
      nombre: 'OV-prueba',
      zona_id: 'z-centro',
      ubicacion: { type: 'Point', coordinates: [-79.9554, -3.2581] },
    });
  });

  it('un evento atrasado no pisa al más nuevo; uno posterior sí', async () => {
    const id = randomUUID();
    await publicarTag(entorno.redis, id, { estado: 'INACTIVO', timestamp: '2026-10-05T00:00:00.000Z' });
    await publicarTag(entorno.redis, id, { estado: 'ACTIVO', timestamp: '2026-10-02T00:00:00.000Z' });
    expect((await guardada(id)).estado).toBe('INACTIVO');

    await publicarTag(entorno.redis, id, { estado: 'RETIRADO', timestamp: '2026-10-09T00:00:00.000Z' });
    await eventualmente(async () => expect((await trampas().findOne({ _id: id }))?.estado).toBe('RETIRADO'));
  });

  it('un evento imposible de guardar se reintenta y termina en la DLQ', async () => {
    const id = randomUUID();
    await publicarTag(entorno.redis, id, { ubicacion: 'esto no es GeoJSON' });
    await eventualmente(async () => {
      const dlq = await entorno.redis.xrange('eventos:tags:dlq', '-', '+');
      expect(dlq).toHaveLength(1);
      expect(dlq[0][1]).toContain(id);
      expect(await pendientes()).toBe(0);
    });
    expect(await trampas().findOne({ _id: id })).toBeNull();
  });

  it('acepta eventos anteriores al campo nombre', async () => {
    const id = randomUUID();
    await publicarTag(entorno.redis, id, { nombre: '' });
    expect((await guardada(id)).nombre).toBeUndefined();
  });

  it('lista las trampas activas por zona y tipo', async () => {
    const id = randomUUID();
    await publicarTag(entorno.redis, id, { zona_id: 'z-norte', tipo: 'VIVIENDA' });
    await guardada(id);

    const { body } = await get('/api/trampas?zona_id=z-norte').expect(200);
    expect(body).toEqual([
      { objeto_id: id, nombre: 'OV-prueba', tipo: 'VIVIENDA', estado: 'ACTIVO', zona_id: 'z-norte', ubicacion: expect.any(Object), parroquia_id: '070150' },
    ]);
    expect((await get('/api/trampas?zona_id=z-norte&tipo=OVITRAMPA').expect(200)).body).toEqual([]);
    expect((await get('/api/trampas/zonas').expect(200)).body).toEqual(['z-centro', 'z-norte']);
  });

  it('busca las trampas cercanas a una posición', async () => {
    const id = randomUUID();
    await publicarTag(entorno.redis, id, { ubicacion: JSON.stringify({ type: 'Point', coordinates: [-79.5, -3.5] }) });
    await guardada(id);

    const { body } = await get('/api/trampas/cercanas?lng=-79.5&lat=-3.5&radio=50').expect(200);
    expect(body.map((t: { objeto_id: string }) => t.objeto_id)).toEqual([id]);
    await get('/api/trampas/cercanas?lng=abc&lat=0').expect(400);
  });

  it('exige token y rol de campo', async () => {
    await request(app.getHttpServer()).get('/api/trampas').expect(401);
    await get('/api/trampas', 'CIUDADANO').expect(403);
  });
});
