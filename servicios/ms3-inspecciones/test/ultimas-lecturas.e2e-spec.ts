import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Entorno, bearer, crearEntorno } from './entorno';

jest.setTimeout(240_000);

describe('GET /api/trampas/ultimas-lecturas (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;

  beforeAll(async () => {
    entorno = await crearEntorno();
    app = await entorno.iniciar({});
  });
  afterAll(() => entorno?.cerrar());

  const get = (rol: string) => request(app.getHttpServer()).get('/api/trampas/ultimas-lecturas').set('Authorization', bearer(rol));
  const punto = { type: 'Point', coordinates: [-79.955, -3.258] };

  const trampa = (extra: Record<string, unknown> = {}) => {
    const _id = randomUUID();
    return entorno.db
      .collection('trampas')
      .insertOne({ _id, nombre: `OV-${_id.slice(0, 4)}`, tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z-a', ubicacion: punto, actualizado_en: new Date(), ...extra } as any)
      .then(() => _id);
  };
  const lectura = (objeto_id: string, timestamp: Date, tipo = 'OVITRAMPA', tecnico_id = 7) =>
    entorno.db.collection('inspecciones').insertOne({
      _id: randomUUID(), objeto_id, tipo, zona_id: 'z-a', tecnico_id, canal: 'QR', timestamp, gps: punto,
      validacion: { firma_ok: true, manual: false, en_geocerca: true },
      formulario: { estado: 'CON_AGUA', huevos: 3 }, fotos: [], sincronizado: true, capturada_offline: false, recibido_en: new Date(),
    } as any);

  it('devuelve la fecha de la última lectura, las más antiguas primero y las nunca leídas al inicio', async () => {
    const vieja = await trampa();
    const nueva = await trampa();
    const nunca = await trampa();
    await lectura(vieja, new Date('2026-11-01T10:00:00Z'));
    await lectura(vieja, new Date('2026-11-20T10:00:00Z'));
    await lectura(nueva, new Date('2026-12-15T10:00:00Z'));
    await lectura(nueva, new Date('2026-12-01T10:00:00Z')); // una anterior no cambia la última

    const { body } = await get('TECNICO').expect(200);
    const ids = body.map((t: any) => t.objeto_id);
    expect(ids.indexOf(nunca)).toBeLessThan(ids.indexOf(vieja));
    expect(ids.indexOf(vieja)).toBeLessThan(ids.indexOf(nueva));
    const por = (id: string) => body.find((t: any) => t.objeto_id === id);
    expect(por(nunca).ultima_lectura).toBeNull();
    expect(por(vieja).ultima_lectura).toBe('2026-11-20T10:00:00.000Z');
    expect(por(nueva).ultima_lectura).toBe('2026-12-15T10:00:00.000Z');
  });

  it('solo ovitrampas activas, y no dice quién ni qué encontró', async () => {
    const retirada = await trampa({ estado: 'RETIRADO' });
    const vivienda = await trampa({ tipo: 'VIVIENDA' });
    const activa = await trampa();
    await lectura(activa, new Date('2026-12-10T10:00:00Z'), 'OVITRAMPA', 4242);
    const { body } = await get('SUPERVISOR').expect(200);
    const ids = body.map((t: any) => t.objeto_id);
    expect(ids).toContain(activa);
    expect(ids).not.toContain(retirada);
    expect(ids).not.toContain(vivienda);
    expect(Object.keys(body.find((t: any) => t.objeto_id === activa)).sort()).toEqual(['nombre', 'objeto_id', 'ultima_lectura', 'zona_id']);
    expect(JSON.stringify(body)).not.toMatch(/4242|tecnico|huevos/);
  });

  it('una visita a otro tipo de objeto no cuenta como lectura de la ovitrampa', async () => {
    const id = await trampa();
    await lectura(id, new Date('2026-12-10T10:00:00Z'), 'VIVIENDA');
    expect((await get('ADMIN').expect(200)).body.find((t: any) => t.objeto_id === id).ultima_lectura).toBeNull();
  });

  it('un ciudadano recibe 403 y sin token 401', async () => {
    await get('CIUDADANO').expect(403);
    await request(app.getHttpServer()).get('/api/trampas/ultimas-lecturas').expect(401);
  });
});
