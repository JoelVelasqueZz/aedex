import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Entorno, bearer, crearEntorno } from './entorno';

jest.setTimeout(240_000);

/** Campo opcional `ubicacion_aproximada` de los reportes ciudadanos (ausente = false). */
describe('reportes: ubicación aproximada (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;

  beforeAll(async () => {
    entorno = await crearEntorno();
    app = await entorno.iniciar({ REPORTES_LIMITE_USUARIO_DIA: '1000', REPORTES_LIMITE_IP_DIA: '1000' });
  });
  afterAll(() => entorno?.cerrar());

  const reportes = () => entorno.db.collection<any>('reportes_ciudadanos');
  const con = (rol: string, sub = '100') => bearer(rol, sub);
  const crear = async (extra: Record<string, unknown> = {}, sub = '100') => {
    const id = randomUUID();
    const res = await request(app.getHttpServer())
      .post('/api/inspecciones/reportes')
      .set('Authorization', con('CIUDADANO', sub))
      .field('datos', JSON.stringify({ id, tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 }, ...extra }));
    return { id, res };
  };
  const reemplazar = (id: string, cuerpo: object, sub = '100') =>
    request(app.getHttpServer()).put(`/api/inspecciones/reportes/${id}`).set('Authorization', con('CIUDADANO', sub)).send(cuerpo);
  const base = { tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 } };

  it('con true se guarda, la persona lo ve en «mios» y supervisión y administración, en la revisión', async () => {
    const { id, res } = await crear({ ubicacion_aproximada: true, canton: 'Machala' });
    expect(res.status).toBe(201);
    expect(res.body.ubicacion_aproximada).toBe(true);
    expect((await reportes().findOne({ _id: id })).ubicacion_aproximada).toBe(true);

    const mios = await request(app.getHttpServer()).get('/api/inspecciones/reportes/mios').set('Authorization', con('CIUDADANO')).expect(200);
    expect(mios.body.find((r: any) => r.id === id).ubicacion_aproximada).toBe(true);

    for (const rol of ['SUPERVISOR', 'ADMIN']) {
      const lista = await request(app.getHttpServer()).get('/api/inspecciones/revision?limite=100').set('Authorization', con(rol, '900')).expect(200);
      expect(lista.body.items.find((r: any) => r.id === id)).toMatchObject({ id, ubicacion_aproximada: true });
    }
  });

  it('ausente o false no deja rastro: el documento queda como antes y la respuesta no trae el campo', async () => {
    const sinCampo = await crear();
    const conFalse = await crear({ ubicacion_aproximada: false });
    for (const { id, res } of [sinCampo, conFalse]) {
      expect(res.status).toBe(201);
      expect('ubicacion_aproximada' in res.body).toBe(false);
      expect(Object.keys(await reportes().findOne({ _id: id })).sort()).toEqual(['_id', 'creado_en', 'simulado', 'tipo_criadero', 'ubicacion', 'usuario_id']);
    }
    const lista = await request(app.getHttpServer()).get('/api/inspecciones/revision?limite=100').set('Authorization', con('SUPERVISOR', '900')).expect(200);
    expect('ubicacion_aproximada' in lista.body.items.find((r: any) => r.id === sinCampo.id)).toBe(false);
  });

  it('el campo no booleano se rechaza con 400 en POST y en PUT', async () => {
    expect((await crear({ ubicacion_aproximada: 'si' })).res.status).toBe(400);
    const { id } = await crear();
    await reemplazar(id, { ...base, ubicacion_aproximada: 1 }).expect(400);
  });

  it('PUT lo acepta: true lo pone y un PUT sin el campo (o con false) lo quita, p. ej. al corregir con GPS', async () => {
    const { id } = await crear({ ubicacion_aproximada: true });
    const igual = await reemplazar(id, { ...base, ubicacion_aproximada: true }).expect(200);
    expect(igual.body.ubicacion_aproximada).toBe(true);
    const sin = await reemplazar(id, base).expect(200);
    expect('ubicacion_aproximada' in sin.body).toBe(false);
    expect('ubicacion_aproximada' in (await reportes().findOne({ _id: id }))).toBe(false);

    const otro = (await crear()).id;
    expect((await reemplazar(otro, { ...base, ubicacion_aproximada: true }).expect(200)).body.ubicacion_aproximada).toBe(true);
    await reemplazar(otro, { ...base, ubicacion_aproximada: false }).expect(200);
    expect('ubicacion_aproximada' in (await reportes().findOne({ _id: otro }))).toBe(false);
  });

  it('un cliente viejo, que nunca manda el campo, sigue funcionando igual', async () => {
    const { id, res } = await crear({ canton: 'Pasaje', publicar_foto: false });
    expect(res.status).toBe(201);
    const put = await reemplazar(id, { ...base, canton: 'Pasaje', publicar_foto: false }).expect(200);
    expect(put.body).toMatchObject({ canton: 'Pasaje', publicar_foto: false });
    expect('ubicacion_aproximada' in put.body).toBe(false);
  });

  it('el validador de Mongo acepta el booleano y rechaza otros tipos, sin endurecer nada más', async () => {
    const doc = (extra: object) => ({
      _id: randomUUID(), usuario_id: '100', tipo_criadero: 'TANQUE', ubicacion: { type: 'Point', coordinates: [-79.955, -3.258] },
      simulado: true, creado_en: new Date(), ...extra,
    });
    await expect(reportes().insertOne(doc({ ubicacion_aproximada: true }))).resolves.toBeDefined();
    await expect(reportes().insertOne(doc({ ubicacion_aproximada: false }))).resolves.toBeDefined();
    await expect(reportes().insertOne(doc({}))).resolves.toBeDefined();
    await expect(reportes().insertOne(doc({ ubicacion_aproximada: 'si' }))).rejects.toThrow();
    await expect(reportes().insertOne(doc({ otro_campo: 1 }))).rejects.toThrow();
  });
});
