import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { semanaDe } from '../src/semana';
import { Entorno, bearer, crearEntorno, eventualmente } from './entorno';

jest.setTimeout(240_000);

describe('PUT /api/inspecciones/reportes/:id (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;

  beforeAll(async () => {
    entorno = await crearEntorno();
    app = await entorno.iniciar({
      PARTICIPACION_HMAC_SECRET: 'clave-hmac-de-participacion-de-prueba-32b',
      REPORTES_LIMITE_USUARIO_DIA: '1000',
      REPORTES_LIMITE_IP_DIA: '1000',
    });
  });
  afterAll(() => entorno?.cerrar());

  const reportes = () => entorno.db.collection<any>('reportes_ciudadanos');
  const nuevo = { tipo_criadero: 'TANQUE', ubicacion: { lat: -3.271649, lng: -79.961451 } };

  /** Un reporte con foto, creado por la API. */
  const crear = async (sub = '100') => {
    const id = randomUUID();
    const foto = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#0a7' } }).jpeg().toBuffer();
    await request(app.getHttpServer())
      .post('/api/inspecciones/reportes')
      .set('Authorization', bearer('CIUDADANO', sub))
      .field('datos', JSON.stringify({ id, tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 } }))
      .attach('foto', foto, { filename: 'f.jpg', contentType: 'image/jpeg' })
      .expect(201);
    return id;
  };
  const put = (id: string, cuerpo: object | string, sub = '100', rol = 'CIUDADANO') =>
    request(app.getHttpServer())
      .put(`/api/inspecciones/reportes/${id}`)
      .set('Authorization', bearer(rol, sub))
      .set('Content-Type', 'application/json')
      .send(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo));

  it('reemplaza lo editable, redondea la ubicación y conserva el resto', async () => {
    const id = await crear();
    const antes = await reportes().findOne({ _id: id });

    const res = await put(id, nuevo).expect(200);

    expect(res.body).toMatchObject({
      id,
      tipo_criadero: 'TANQUE',
      ubicacion: { lat: -3.272, lng: -79.961 },
      tiene_foto: true,
      simulado: true,
      creado_en: antes.creado_en.toISOString(),
    });
    expect(res.body.usuario_id).toBeUndefined();
    expect(await reportes().findOne({ _id: id })).toEqual({
      ...antes,
      tipo_criadero: 'TANQUE',
      ubicacion: { type: 'Point', coordinates: [-79.961, -3.272] },
    });
  });

  it('es idempotente: repetir deja el mismo documento, sin tocar cupo ni participación', async () => {
    const id = await crear('110');
    const hll = `activos:ciudadanos:${semanaDe(new Date()).id}`;
    await eventualmente(async () => expect(await entorno.redis.exists(hll)).toBe(1));
    const cupos = async () => {
      const claves = (await entorno.redis.keys('reportes:*')).sort();
      return Promise.all(claves.map(async (c) => [c, await entorno.redis.get(c)]));
    };
    const [cupo, unicos, cuantos] = [await cupos(), await entorno.redis.pfcount(hll), await reportes().countDocuments()];

    const primera = await put(id, nuevo, '110').expect(200);
    const documento = await reportes().findOne({ _id: id });
    const segunda = await put(id, nuevo, '110').expect(200);

    expect(segunda.body).toEqual(primera.body);
    expect(await reportes().findOne({ _id: id })).toEqual(documento);
    expect(await cupos()).toEqual(cupo);
    expect(await entorno.redis.pfcount(hll)).toBe(unicos);
    expect(await reportes().countDocuments()).toBe(cuantos);
  });

  it('responde 400 a un reemplazo parcial, inválido, con campos de más o que no es un objeto', async () => {
    const id = await crear('120');
    const antes = await reportes().findOne({ _id: id });
    const malos: (object | string)[] = [
      {},
      { tipo_criadero: 'TANQUE' },
      { ubicacion: nuevo.ubicacion },
      { ...nuevo, tipo_criadero: 'PISCINA' },
      { ...nuevo, ubicacion: { lat: -91, lng: 0 } },
      { ...nuevo, usuario_id: '1' },
      { ...nuevo, simulado: false },
      { ...nuevo, foto: 'x' },
      [],
      [nuevo],
      '{mal',
      '',
    ];
    for (const cuerpo of malos) expect([cuerpo, (await put(id, cuerpo, '120')).status]).toEqual([cuerpo, 400]);
    expect(await reportes().findOne({ _id: id })).toEqual(antes);
  });

  it('responde 404 si no existe, es ajeno o el id no es un UUID, sin crear ni modificar', async () => {
    const id = await crear('130');
    const antes = await reportes().findOne({ _id: id });
    const inexistente = randomUUID();
    const total = await reportes().countDocuments();

    const ajeno = await put(id, nuevo, '131').expect(404);
    const nada = await put(inexistente, nuevo, '131').expect(404);
    await put('no-es-un-id', nuevo, '131').expect(404);

    expect(ajeno.body).toEqual(nada.body);
    expect(await reportes().findOne({ _id: id })).toEqual(antes);
    expect(await reportes().countDocuments()).toBe(total);
  });

  it('sin token responde 401 y otro rol 403', async () => {
    const id = await crear('140');
    const antes = await reportes().findOne({ _id: id });
    await request(app.getHttpServer()).put(`/api/inspecciones/reportes/${id}`).send(nuevo).expect(401);
    for (const rol of ['TECNICO', 'SUPERVISOR', 'ADMIN']) await put(id, nuevo, '140', rol).expect(403);
    expect(await reportes().findOne({ _id: id })).toEqual(antes);
  });
});
