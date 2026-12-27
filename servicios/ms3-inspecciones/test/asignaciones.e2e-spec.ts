import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import request from 'supertest';
import { aplicar, proponer } from '../src/asignaciones/propuesta';
import { ARCHIVO_OFICIALES, ARCHIVO_URBANAS } from '../src/parroquias/carga';
import { Entorno, bearer, crearEntorno } from './entorno';

jest.setTimeout(240_000);

const MACHALA = '070150';
const RETIRO = '070152';
const HUAQUILLAS = '070750';
const caja = (x0: number, y0: number, x1: number, y1: number) => ({
  type: 'MultiPolygon', coordinates: [[[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]],
});
const urbana = (codigo_cne: string, nombre: string, canton: string, parroquia_oficial: string, geometria: object) =>
  ({ codigo_cne, nombre, canton, parroquia_oficial, geometria, geometria_mapa: geometria, nota: null });
const URBANAS_PRUEBA = {
  fuente: 'Prueba', licencia: 'Prueba',
  parroquias: [
    urbana('350', 'Machala', 'Machala', MACHALA, caja(-79.96, -3.262, -79.95, -3.254)),
    urbana('351', 'Jubones', 'Machala', MACHALA, caja(-79.95, -3.262, -79.94, -3.254)),
    urbana('700', 'Hualtaco', 'Huaquillas', HUAQUILLAS, caja(-80.24, -3.49, -80.23, -3.48)),
  ],
};

describe('asignación de parroquias a técnicos (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let carpeta: string;

  beforeAll(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'asignaciones-'));
    copyFileSync(join('datos', ARCHIVO_OFICIALES), join(carpeta, ARCHIVO_OFICIALES));
    mkdirSync(join(carpeta, 'urbanas-prefectura'));
    writeFileSync(join(carpeta, ARCHIVO_URBANAS), gzipSync(JSON.stringify(URBANAS_PRUEBA)));
    entorno = await crearEntorno();
    app = await entorno.iniciar({ PARROQUIAS_DIR: carpeta, PARROQUIAS_URBANAS: 'si' });
  });
  afterAll(async () => {
    delete process.env.PARROQUIAS_DIR;
    delete process.env.PARROQUIAS_URBANAS;
    await entorno?.cerrar();
    if (carpeta) rmSync(carpeta, { recursive: true, force: true });
  });
  beforeEach(() => entorno.db.collection('asignaciones').deleteMany({}));

  const api = (metodo: 'get' | 'put', ruta: string, rol?: string, sub = '900') => {
    const r = request(app.getHttpServer())[metodo](`/api/asignaciones${ruta}`);
    return rol ? r.set('Authorization', bearer(rol, sub)) : r;
  };
  const asignar = (tecnico: number | string, parroquias: unknown, rol = 'SUPERVISOR') => api('put', `/${tecnico}`, rol).send({ parroquias });

  it('supervisión asigna, cambia y ve las de todos; el técnico recibe solo las suyas', async () => {
    const r = await asignar(7, [MACHALA, 'u351']).expect(200);
    expect(r.body).toEqual({ tecnico_id: 7, parroquias: [MACHALA, 'u351'], asignado_por: 900, actualizado_en: expect.any(String) });
    await asignar(8, [RETIRO], 'ADMIN').expect(200);
    await asignar(7, [RETIRO]).expect(200);

    const todas = await api('get', '', 'SUPERVISOR').expect(200);
    expect(todas.body.map((a: any) => [a.tecnico_id, a.parroquias])).toEqual([[7, [RETIRO]], [8, [RETIRO]]]);
    const mias = await api('get', '/mias', 'TECNICO', '7').expect(200);
    expect(mias.body).toEqual({ parroquias: [RETIRO] });
  });

  it('sin asignación, el técnico recibe una lista vacía', async () => {
    expect((await api('get', '/mias', 'TECNICO', '55').expect(200)).body).toEqual({ parroquias: [] });
  });

  it('se puede dejar a alguien sin parroquias', async () => {
    await asignar(7, [MACHALA]).expect(200);
    expect((await asignar(7, []).expect(200)).body.parroquias).toEqual([]);
  });

  it('rechaza códigos que no existen, repetidos o mal escritos, y no cambia nada', async () => {
    await asignar(7, [MACHALA]).expect(200);
    for (const malas of [['079999'], ['u999999'], [MACHALA, MACHALA], ['Machala'], 'Machala', [{ $ne: 1 }], undefined]) {
      expect([malas, (await asignar(7, malas)).status]).toEqual([malas, 400]);
    }
    await asignar('siete', [MACHALA]).expect(400);
    await asignar(0, [MACHALA]).expect(400);
    await api('put', '/7', 'SUPERVISOR').send({ parroquias: [MACHALA], asignado_por: 1 }).expect(400);
    expect((await api('get', '/mias', 'TECNICO', '7')).body).toEqual({ parroquias: [MACHALA] });
  });

  it('cada acción es de su rol', async () => {
    for (const rol of ['TECNICO', 'CIUDADANO']) {
      await api('get', '', rol, '7').expect(403);
      await asignar(7, [MACHALA], rol).expect(403);
    }
    await api('get', '/mias', 'CIUDADANO').expect(403);
    await api('get', '').expect(401);
    await api('get', '/mias').expect(401);
    await api('put', '/7').send({ parroquias: [] }).expect(401);
  });

  it('cada cambio queda en la auditoría, con quién, a quién y qué había', async () => {
    await asignar(7, [MACHALA]).expect(200);
    await asignar(7, [RETIRO]).expect(200);
    const [ultima] = await entorno.db.collection('auditoria').find({ accion: 'asignacion.cambiada' }).sort({ _id: -1 }).limit(1).toArray();
    expect(ultima).toMatchObject({ usuario_id: 900, detalle: { tecnico_id: 7, antes: [MACHALA], parroquias: [RETIRO] } });
  });

  it('la base rechaza un documento fuera del esquema', async () => {
    const c = entorno.db.collection<any>('asignaciones');
    const bien = { _id: 1, parroquias: [MACHALA], asignado_por: null, actualizado_en: new Date() };
    await expect(c.insertOne(bien)).resolves.toBeDefined();
    for (const mal of [{ _id: '2' }, { _id: 2, parroquias: [MACHALA, MACHALA] }, { _id: 2, parroquias: ['x'] }, { _id: 2, otro: 1 }]) {
      await expect(c.insertOne({ ...bien, ...mal })).rejects.toMatchObject({ code: 121 });
    }
  });

  describe('asignación inicial', () => {
    const punto = { type: 'Point' as const, coordinates: [-79.9554, -3.2581] };
    const trampa = (parroquia_id?: string, urbana_id?: string) => ({
      _id: randomUUID(), tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z', ubicacion: punto, actualizado_en: new Date(),
      ...(parroquia_id && { parroquia_id }), ...(urbana_id && { urbana_id }),
    });
    const visita = (objeto_id: string, tecnico_id: number, demo = true) => ({
      _id: randomUUID(), objeto_id, tipo: 'OVITRAMPA', zona_id: 'z', tecnico_id, canal: 'QR', timestamp: new Date(), gps: punto,
      validacion: { firma_ok: true, manual: false, en_geocerca: true }, formulario: { estado: 'CON_AGUA', huevos: 0 }, fotos: [],
      sincronizado: true, capturada_offline: false, recibido_en: new Date(), ...(demo && { lote: 'datos-demo', simulado: true }),
    });

    beforeAll(async () => {
      const [centro, jubones, retiro, hualtaco, fuera] = [
        trampa(MACHALA, 'u350'), trampa(MACHALA, 'u351'), trampa(RETIRO), trampa(HUAQUILLAS, 'u700'), trampa(),
      ];
      await entorno.db.collection<any>('trampas').insertMany([centro, jubones, retiro, hualtaco, fuera]);
      await entorno.db.collection<any>('inspecciones').insertMany([
        visita(centro._id, 1), visita(centro._id, 1), visita(jubones._id, 1),
        visita(jubones._id, 2), visita(retiro._id, 2),
        visita(hualtaco._id, 3), visita(fuera._id, 3),
        visita(retiro._id, 4, false), // hecha a mano: no cuenta
      ]);
    });

    it('propone la parroquia oficial, y las urbanas solo si varios técnicos comparten la cabecera', async () => {
      expect(await proponer(entorno.db)).toEqual([
        { tecnico_id: 1, parroquias: ['u350', 'u351'] },
        { tecnico_id: 2, parroquias: [RETIRO, 'u351'] },
        { tecnico_id: 3, parroquias: [HUAQUILLAS] },
      ]);
    });

    it('proponer no escribe nada', async () => {
      await proponer(entorno.db);
      expect(await entorno.db.collection('asignaciones').countDocuments()).toBe(0);
    });

    it('aplicar no pisa a quien ya tiene, ni aunque la suya esté vacía, y repetirlo no cambia nada', async () => {
      await asignar(2, []).expect(200);
      const propuesta = await proponer(entorno.db);
      expect(await aplicar(entorno.db, propuesta)).toEqual([1, 3]);
      const antes = await entorno.db.collection('asignaciones').find().sort({ _id: 1 }).toArray();
      expect(antes.map((a: any) => [a._id, a.parroquias, a.asignado_por])).toEqual([
        [1, ['u350', 'u351'], null], [2, [], 900], [3, [HUAQUILLAS], null],
      ]);
      expect(await aplicar(entorno.db, propuesta)).toEqual([]);
      expect(await entorno.db.collection('asignaciones').find().sort({ _id: 1 }).toArray()).toEqual(antes);
    });
  });
});
