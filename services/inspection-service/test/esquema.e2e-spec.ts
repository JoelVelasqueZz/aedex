import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Entorno, crearEntorno } from './entorno';

jest.setTimeout(240_000);

describe('esquema e índices (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;

  beforeAll(async () => {
    entorno = await crearEntorno();
    app = await entorno.iniciar();
  });
  afterAll(() => entorno?.cerrar());

  const indices = async (coleccion: string) => entorno.db.collection(coleccion).indexes();
  const conClave = async (coleccion: string, clave: object) =>
    (await indices(coleccion)).find((i) => JSON.stringify(i.key) === JSON.stringify(clave));

  it('responde en /health sin token', async () => {
    await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok' });
  });

  it('crea los índices de inspecciones, trampas y auditoría', async () => {
    expect(await conClave('inspecciones', { gps: '2dsphere' })).toBeDefined();
    expect(await conClave('inspecciones', { objeto_id: 1, timestamp: -1 })).toBeDefined();
    expect(await conClave('inspecciones', { zona_id: 1, timestamp: -1 })).toBeDefined();
    expect((await conClave('inspecciones', { timestamp: -1 }))?.partialFilterExpression).toEqual({ sincronizado: false });
    expect(await conClave('trampas', { ubicacion: '2dsphere' })).toBeDefined();
    expect((await conClave('auditoria', { creado_en: 1 }))?.expireAfterSeconds).toBe(7_776_000);
  });

  it.each(['inspecciones', 'trampas', 'auditoria'])('rechaza documentos inválidos en %s', async (coleccion) => {
    await expect(entorno.db.collection(coleccion).insertOne({ cualquier: 'cosa' })).rejects.toMatchObject({ code: 121 });
  });

  it('puede arrancar de nuevo sobre colecciones que ya existen', async () => {
    const otra = await entorno.iniciar();
    await request(otra.getHttpServer()).get('/health').expect(200);
  });
});
