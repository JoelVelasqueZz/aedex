import { randomUUID } from 'node:crypto';
import { arrancar, Entorno, token } from './apoyo';

jest.setTimeout(240_000);

describe('lotes de QR sin ubicación (e2e)', () => {
  let e: Entorno;
  const crear = (cuerpo: object, rol = 'SUPERVISOR') =>
    e.http().post('/api/objetos/lotes').set('Authorization', token(rol, '7')).send(cuerpo);
  const contar = async (tabla: string) => (await e.ds.query(`SELECT count(*)::int AS n FROM ${tabla}`))[0].n;

  beforeAll(async () => {
    e = await arrancar();
  });
  afterAll(() => e?.cerrar());

  it('crea las trampas sin instalar, con código correlativo, etiqueta QR y sin publicar eventos', async () => {
    const id = randomUUID();
    const r = await crear({ id, cantidad: 3, nota: 'Machala, enero' }).expect(201);

    expect(r.body).toMatchObject({ id, cantidad: 3, nota: 'Machala, enero', creado_por: 7, sin_instalar: 3 });
    expect(r.body.trampas.map((t: any) => t.nombre)).toEqual(['OV-0001', 'OV-0002', 'OV-0003']);
    const una = await e.http().get(`/api/objetos/${r.body.trampas[0].id}`).set('Authorization', token('SUPERVISOR')).expect(200);
    expect(una.body).toMatchObject({
      tipo: 'OVITRAMPA', estado: 'SIN_INSTALAR', ubicacion: null, zona_id: null, instalado_en: null, lote_qr_id: id,
    });
    expect(await contar(`etiqueta WHERE canal = 'QR' AND activa`)).toBe(3);
    expect(await e.redis.exists('eventos:tags')).toBe(0);
  });

  it('no lleva la marca de los datos de demostración', async () => {
    expect(await contar('objeto_campo WHERE lote IS NOT NULL')).toBe(0);
  });

  it('repetir el mismo id devuelve el mismo lote sin duplicar, también a la vez', async () => {
    const id = randomUUID();
    const antes = await contar('objeto_campo');
    const dos = await Promise.all([crear({ id, cantidad: 2 }), crear({ id, cantidad: 2 })]);
    expect(dos.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(dos[0].body).toEqual(dos[1].body);
    expect(await contar('objeto_campo')).toBe(antes + 2);
  });

  it('el mismo id con otra cantidad es un conflicto', async () => {
    const id = randomUUID();
    await crear({ id, cantidad: 1 }).expect(201);
    await crear({ id, cantidad: 2 }).expect(409);
  });

  it.each([0, 101, 1.5, '3'])('rechaza la cantidad %p', async (cantidad) => {
    await crear({ id: randomUUID(), cantidad }).expect(400);
  });

  it('acepta el máximo de 100', async () => {
    const r = await crear({ id: randomUUID(), cantidad: 100 }).expect(201);
    expect(r.body.trampas).toHaveLength(100);
  });

  it('lista los lotes, el más nuevo primero, con las que faltan por instalar', async () => {
    const id = randomUUID();
    const r = await crear({ id, cantidad: 2 }).expect(201);
    await e.http().patch(`/api/objetos/${r.body.trampas[0].id}`).set('Authorization', token('ADMIN')).send({ estado: 'RETIRADO' }).expect(200);
    const lista = await e.http().get('/api/objetos/lotes').set('Authorization', token('ADMIN')).expect(200);
    expect(lista.body[0]).toMatchObject({ id, cantidad: 2, sin_instalar: 1, nota: null });
  });

  it('solo supervisión y administración', async () => {
    const cuerpo = { id: randomUUID(), cantidad: 1 };
    await e.http().post('/api/objetos/lotes').send(cuerpo).expect(401);
    for (const rol of ['TECNICO', 'CIUDADANO']) {
      await crear(cuerpo, rol).expect(403);
      await e.http().get('/api/objetos/lotes').set('Authorization', token(rol)).expect(403);
    }
  });

  it('se pueden filtrar las sin instalar', async () => {
    const r = await e.http().get('/api/objetos?estado=SIN_INSTALAR').set('Authorization', token('ADMIN')).expect(200);
    expect(r.body.length).toBeGreaterThan(0);
    expect(r.body.every((o: any) => o.estado === 'SIN_INSTALAR')).toBe(true);
  });
});
