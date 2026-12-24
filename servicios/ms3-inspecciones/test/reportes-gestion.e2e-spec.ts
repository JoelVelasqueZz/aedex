import { INestApplication } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { createHmac, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { semanaDe } from '../src/semana';
import { Entorno, bearer, crearEntorno, eventualmente } from './entorno';

jest.setTimeout(240_000);

const CLAVE = 'clave-hmac-de-participacion-de-prueba-32b';

/** Lo que una persona puede hacer con sus propios reportes: ver, editar, quitar la foto y anular. */
describe('gestión de los reportes propios (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let foto: Buffer;
  let sub = 1000;
  /** Cada caso usa una persona distinta para que no se pisen. */
  const persona = () => String(++sub);

  beforeAll(async () => {
    entorno = await crearEntorno();
    app = await entorno.iniciar({
      PARTICIPACION_HMAC_SECRET: CLAVE,
      REPORTES_LIMITE_USUARIO_DIA: '1000',
      REPORTES_LIMITE_IP_DIA: '1000',
    });
    foto = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#0a7' } }).jpeg().toBuffer();
  });
  afterAll(() => entorno?.cerrar());

  const reportes = () => entorno.db.collection<any>('reportes_ciudadanos');
  const auditoria = () => entorno.db.collection<any>('auditoria');
  const fotosDe = (id: string) => entorno.db.collection('fotos_reportes.files').countDocuments({ 'metadata.reporte_id': id });
  const trozos = (fotoId: ObjectId) => entorno.db.collection('fotos_reportes.chunks').countDocuments({ files_id: fotoId });

  const api = (metodo: 'get' | 'post' | 'put' | 'patch' | 'delete', ruta: string, quien: string, rol = 'CIUDADANO') =>
    request(app.getHttpServer())[metodo](ruta).set('Authorization', bearer(rol, quien));
  const RUTA = '/api/inspecciones/reportes';
  const ver = (id: string, quien: string) => api('get', `${RUTA}/${id}`, quien);
  const anular = (id: string, quien: string) => api('post', `${RUTA}/${id}/anular`, quien);
  const editar = (id: string, quien: string, cuerpo: object) => api('put', `${RUTA}/${id}`, quien).send(cuerpo);
  const revisar = (id: string, cuerpo: object) => api('patch', `/api/inspecciones/revision/${id}`, '55', 'SUPERVISOR').send(cuerpo);
  const bandeja = (consulta = '') => api('get', `/api/inspecciones/revision?limite=100${consulta}`, '55', 'SUPERVISOR');
  const resumen = async () => (await api('get', '/api/inspecciones/revision/resumen', '55', 'SUPERVISOR').expect(200)).body;

  const BASE = { tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 } };
  const crear = async (quien: string, extra: Record<string, unknown> = {}, conFoto = false) => {
    const id = randomUUID();
    const r = request(app.getHttpServer())
      .post(RUTA)
      .set('Authorization', bearer('CIUDADANO', quien))
      .field('datos', JSON.stringify({ id, ...BASE, ...extra }));
    if (conFoto) r.attach('foto', foto, { filename: 'f.jpg', contentType: 'image/jpeg' });
    await r.expect(201);
    return id;
  };

  const cerrar = (id: string, estado: 'ATENDIDO' | 'DESCARTADO' = 'ATENDIDO') =>
    revisar(id, { estado_esperado: 'RECIBIDO', estado, motivo: estado === 'ATENDIDO' ? 'VISITADO' : 'DUPLICADO' }).expect(200);

  describe('ver', () => {
    it('su autor ve el detalle con estado y versión, sin autor, revisor ni historial', async () => {
      const yo = persona();
      const id = await crear(yo, { canton: 'Machala' }, true);
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' }).expect(200);

      const res = await ver(id, yo).expect(200);

      expect(res.body).toMatchObject({ id, estado: 'EN_REVISION', canton: 'Machala', tiene_foto: true });
      expect(res.body.version).toMatch(/^[0-9a-f]{16}$/);
      expect(JSON.stringify(res.body)).not.toMatch(/usuario_id|revisor|historial/);
    });

    it('lo ajeno responde igual que lo inexistente, en el detalle y en la foto', async () => {
      const yo = persona();
      const id = await crear(yo, {}, true);
      const otro = persona();
      for (const ruta of ['', '/foto']) {
        const ajeno = await api('get', `${RUTA}/${id}${ruta}`, otro).expect(404);
        const nada = await api('get', `${RUTA}/${randomUUID()}${ruta}`, otro).expect(404);
        await api('get', `${RUTA}/no-es-uuid${ruta}`, otro).expect(404);
        expect(ajeno.body).toEqual(nada.body);
      }
    });

    it('su autor descarga su foto; sin foto es 404', async () => {
      const yo = persona();
      const con = await crear(yo, {}, true);
      const r = await api('get', `${RUTA}/${con}/foto`, yo).expect(200);
      expect(r.headers['content-type']).toMatch(/image\/jpeg/);
      await api('get', `${RUTA}/${await crear(yo)}/foto`, yo).expect(404);
    });

    it('las rutas nuevas son solo de CIUDADANO', async () => {
      const id = await crear(persona());
      const rutas = [['get', `${RUTA}/${id}`], ['get', `${RUTA}/${id}/foto`], ['post', `${RUTA}/${id}/anular`], ['delete', `${RUTA}/${id}/foto`]] as const;
      for (const [metodo, ruta] of rutas) {
        for (const rol of ['TECNICO', 'SUPERVISOR', 'ADMIN']) await api(metodo, ruta, '7', rol).expect(403);
        await request(app.getHttpServer())[metodo](ruta).expect(401);
      }
      expect((await reportes().findOne({ _id: id })).revision).toBeUndefined();
    });
  });

  describe('anular', () => {
    it('no borra el registro: queda ANULADO en el historial y sin la foto', async () => {
      const yo = persona();
      const id = await crear(yo, { canton: 'Pasaje' }, true);
      const antes = await reportes().findOne({ _id: id });
      expect(await trozos(antes.foto)).toBeGreaterThan(0);

      const res = await anular(id, yo).expect(200);

      expect(res.body).toMatchObject({ id, estado: 'ANULADO', tiene_foto: false, canton: 'Pasaje' });
      const doc = await reportes().findOne({ _id: id });
      expect(doc).toMatchObject({ usuario_id: yo, tipo_criadero: 'LLANTA', creado_en: antes.creado_en });
      expect(doc.foto).toBeUndefined();
      expect(doc.revision).toMatchObject({ estado: 'ANULADO', revisor_id: null });
      expect(doc.revision.historial.map((h: any) => [h.estado, h.revisor_id])).toEqual([['ANULADO', null]]);
      expect(await fotosDe(id)).toBe(0);
      expect(await trozos(antes.foto)).toBe(0);
      const mios = (await api('get', `${RUTA}/mios`, yo).expect(200)).body;
      expect(mios).toEqual([expect.objectContaining({ id, estado: 'ANULADO' })]);
    });

    it('«borrar todos» sí se lleva también el registro de los anulados', async () => {
      const yo = persona();
      const anulado = await crear(yo, {}, true);
      const vigente = await crear(yo, {}, true);
      await anular(anulado, yo).expect(200);

      const res = await api('delete', `${RUTA}/mios`, yo).expect(200);

      expect(res.body).toEqual({ borrados: 2 });
      expect(await reportes().countDocuments({ usuario_id: yo })).toBe(0);
      expect(await fotosDe(anulado)).toBe(0);
      expect(await fotosDe(vigente)).toBe(0);
    });

    it('quita el motivo de «por corregir»', async () => {
      const yo = persona();
      const id = await crear(yo);
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'POR_CORREGIR', motivo: 'UBICACION_DUDOSA' }).expect(200);
      const res = await anular(id, yo).expect(200);
      expect(res.body.motivo).toBeUndefined();
      expect((await reportes().findOne({ _id: id })).revision.motivo).toBeUndefined();
    });

    it('repetirlo responde 200 sin cambiar nada y limpia una foto que hubiera quedado', async () => {
      const yo = persona();
      const id = await crear(yo, {}, true);
      const { foto: fotoId } = await reportes().findOne({ _id: id });
      await anular(id, yo).expect(200);
      const doc = await reportes().findOne({ _id: id });
      // Como si el primer intento se hubiera cortado antes de borrar el archivo
      await entorno.db.collection('fotos_reportes.files').insertOne({ _id: fotoId, metadata: { reporte_id: id }, length: 0, chunkSize: 1, uploadDate: new Date() });

      await anular(id, yo).expect(200);

      expect(await reportes().findOne({ _id: id })).toEqual(doc);
      expect(await fotosDe(id)).toBe(0);
    });

    it.each(['ATENDIDO', 'DESCARTADO'] as const)('un reporte %s no se anula: 409 y el documento no cambia', async (estado) => {
      const yo = persona();
      const id = await crear(yo, {}, true);
      await cerrar(id, estado);
      const antes = await reportes().findOne({ _id: id });

      const res = await anular(id, yo).expect(409);

      expect(res.body.estado_actual).toBe(estado);
      expect(await reportes().findOne({ _id: id })).toEqual(antes);
      expect(await fotosDe(id)).toBe(1);
    });

    it('uno ajeno o inexistente responde 404 y no cambia', async () => {
      const id = await crear(persona());
      const otro = persona();
      const antes = await reportes().findOne({ _id: id });
      const ajeno = await anular(id, otro).expect(404);
      const nada = await anular(randomUUID(), otro).expect(404);
      await anular('no-es-uuid', otro).expect(404);
      expect(ajeno.body).toEqual(nada.body);
      expect(await reportes().findOne({ _id: id })).toEqual(antes);
    });

    it('anulado ya no se edita, ni lo revisa supervisión', async () => {
      const yo = persona();
      const id = await crear(yo);
      await anular(id, yo).expect(200);
      const antes = await reportes().findOne({ _id: id });

      const edicion = await editar(id, yo, { ...BASE, tipo_criadero: 'TANQUE' }).expect(409);
      expect(edicion.body.estado_actual).toBe('ANULADO');
      await api('delete', `${RUTA}/${id}/foto`, yo).expect(409);
      const cierre = await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'ATENDIDO', motivo: 'VISITADO' }).expect(409);
      expect(cierre.body.estado_actual).toBe('ANULADO');
      expect(await reportes().findOne({ _id: id })).toEqual(antes);
    });

    it('supervisión no puede poner ANULADO', async () => {
      const id = await crear(persona());
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'ANULADO' }).expect(400);
      await revisar(id, { estado_esperado: 'ANULADO', estado: 'RECIBIDO' }).expect(400);
      expect((await reportes().findOne({ _id: id })).revision).toBeUndefined();
    });

    it('si anula y supervisión cierra a la vez, gana uno solo', async () => {
      for (let i = 0; i < 6; i++) {
        const yo = persona();
        const id = await crear(yo);
        const [a, s] = await Promise.all([
          anular(id, yo),
          revisar(id, { estado_esperado: 'RECIBIDO', estado: 'ATENDIDO', motivo: 'VISITADO' }),
        ]);
        expect([a.status, s.status].sort()).toEqual([200, 409]);
        const { revision } = await reportes().findOne({ _id: id });
        expect(revision.historial).toHaveLength(1);
        expect(revision.estado).toBe(a.status === 200 ? 'ANULADO' : 'ATENDIDO');
      }
    });

    it('no publica ningún evento: los reportes no alimentan alertas ni indicadores', async () => {
      const yo = persona();
      const id = await crear(yo);
      const antes = await entorno.redis.xlen('eventos:inspecciones');
      await anular(id, yo).expect(200);
      expect(await entorno.redis.xlen('eventos:inspecciones')).toBe(antes);
    });
  });

  describe('quitar la foto', () => {
    it('quita solo la foto, borra el archivo y conserva el estado; repetirlo da 200', async () => {
      const yo = persona();
      const id = await crear(yo, { canton: 'Zaruma' }, true);
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' }).expect(200);
      const antes = await reportes().findOne({ _id: id });

      const res = await api('delete', `${RUTA}/${id}/foto`, yo).expect(200);
      await api('delete', `${RUTA}/${id}/foto`, yo).expect(200);

      expect(res.body).toMatchObject({ id, tiene_foto: false, estado: 'EN_REVISION', canton: 'Zaruma' });
      const { foto: _, ...resto } = antes;
      expect(await reportes().findOne({ _id: id })).toEqual(resto);
      expect(await fotosDe(id)).toBe(0);
    });

    it('en uno atendido responde 409 y la foto sigue', async () => {
      const yo = persona();
      const id = await crear(yo, {}, true);
      await cerrar(id);
      await api('delete', `${RUTA}/${id}/foto`, yo).expect(409);
      expect(await fotosDe(id)).toBe(1);
      await api('delete', `${RUTA}/${id}/foto`, persona()).expect(404);
    });
  });

  describe('editar y revisar a la vez', () => {
    const version = async (id: string, quien: string) => (await ver(id, quien).expect(200)).body.version as string;

    it('si la persona cambió el reporte, el cierre de supervisión con la versión vieja recibe 409', async () => {
      const yo = persona();
      const id = await crear(yo);
      const vista = (await bandeja().expect(200)).body.items.find((r: any) => r.id === id);
      expect(vista.version).toBe(await version(id, yo));
      await editar(id, yo, { ...BASE, tipo_criadero: 'TANQUE', version: vista.version }).expect(200);

      const res = await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'ATENDIDO', motivo: 'VISITADO', version: vista.version }).expect(409);

      expect(res.body).toMatchObject({ estado_actual: 'RECIBIDO', reporte: { id, tipo_criadero: 'TANQUE' } });
      expect(res.body.message).toContain('cambió este reporte');
      expect((await reportes().findOne({ _id: id })).revision).toBeUndefined();
      // Con la versión nueva sí cierra
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'ATENDIDO', motivo: 'VISITADO', version: res.body.reporte.version }).expect(200);
    });

    it('sin versión (apps ya instaladas) supervisión y ciudadanía siguen funcionando', async () => {
      const yo = persona();
      const id = await crear(yo);
      await editar(id, yo, { ...BASE, tipo_criadero: 'TANQUE' }).expect(200);
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'ATENDIDO', motivo: 'VISITADO' }).expect(200);
    });

    it('tomarlo para revisión no impide editarlo: la versión no cambia con el estado', async () => {
      const yo = persona();
      const id = await crear(yo);
      const v = await version(id, yo);
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' }).expect(200);
      const res = await editar(id, yo, { ...BASE, tipo_criadero: 'TANQUE', version: v }).expect(200);
      expect(res.body).toMatchObject({ estado: 'EN_REVISION', tipo_criadero: 'TANQUE' });
      expect(res.body.version).not.toBe(v);
    });

    it('una edición atrasada desde otro teléfono recibe 409; el reintento de la misma recibe 200', async () => {
      const yo = persona();
      const id = await crear(yo);
      const v = await version(id, yo);
      await editar(id, yo, { ...BASE, tipo_criadero: 'TANQUE', version: v }).expect(200);
      const antes = await reportes().findOne({ _id: id });

      await editar(id, yo, { ...BASE, tipo_criadero: 'CANALETA', version: v }).expect(409);
      await editar(id, yo, { ...BASE, tipo_criadero: 'TANQUE', version: v }).expect(200);

      expect(await reportes().findOne({ _id: id })).toEqual(antes);
    });

    it('una versión mal formada es 400', async () => {
      const yo = persona();
      const id = await crear(yo);
      await editar(id, yo, { ...BASE, version: 'nueva' }).expect(400);
    });
  });

  describe('lo anulado no cuenta', () => {
    it('sale del total, del tipo, del cantón y del día, y se ve aparte', async () => {
      const yo = persona();
      const id = await crear(yo, { canton: 'Chilla', tipo_criadero: 'MACETA_O_FLORERO' });
      const antes = await resumen();
      await anular(id, yo).expect(200);
      const despues = await resumen();

      expect(despues.total).toBe(antes.total - 1);
      expect(despues.anulados).toBe(antes.anulados + 1);
      expect(despues.por_canton.Chilla).toBe(antes.por_canton.Chilla - 1);
      expect(despues.por_tipo.MACETA_O_FLORERO ?? 0).toBe(antes.por_tipo.MACETA_O_FLORERO - 1);
      expect(despues.ultimos_7_dias).toBe(antes.ultimos_7_dias - 1);
      expect(despues.por_dia.at(-1).n).toBe(antes.por_dia.at(-1).n - 1);
      expect(Object.keys(despues.por_estado)).toHaveLength(5);
      expect(despues.total + despues.anulados).toBe(await reportes().countDocuments());
    });

    it('la bandeja lo muestra marcado como anulado y se puede filtrar', async () => {
      const yo = persona();
      const id = await crear(yo);
      await anular(id, yo).expect(200);
      const todos = (await bandeja().expect(200)).body.items;
      expect(todos.find((r: any) => r.id === id)).toMatchObject({ estado: 'ANULADO' });
      const anulados = (await bandeja('&estado=ANULADO').expect(200)).body.items;
      expect(anulados.map((r: any) => r.id)).toContain(id);
      expect(anulados.every((r: any) => r.estado === 'ANULADO')).toBe(true);
      const recibidos = (await bandeja('&estado=RECIBIDO').expect(200)).body.items;
      expect(recibidos.map((r: any) => r.id)).not.toContain(id);
      expect(JSON.stringify(todos)).not.toContain('usuario_id');
    });

    it('quien solo tiene reportes anulados deja de contar como ciudadano que reporta, en Redis y en MongoDB', async () => {
      const semana = semanaDe(new Date()).id;
      const clave = `activos:ciudadanos:${semana}`;
      const consultar = async () =>
        (await api('get', `/api/inspecciones/participacion?semana=${semana}`, '55', 'SUPERVISOR').expect(200)).body;
      const huella = (u: string) => createHmac('sha256', CLAVE).update(u).digest('hex');
      const yo = persona();
      const id = await crear(yo);
      await eventualmente(async () => expect((await consultar()).calculado_con).toBe('redis'));
      const antes = (await consultar()).unicos;

      await anular(id, yo).expect(200);

      await eventualmente(async () => expect((await consultar()).unicos).toBe(antes - 1));
      // Reconstruido desde MongoDB tampoco está
      await entorno.redis.del(clave);
      expect((await consultar()).unicos).toBe(antes - 1);
      expect(await entorno.redis.pfadd(clave, huella(yo))).toBe(1);
    });
  });

  describe('auditoría', () => {
    it('anota qué se hizo, con los nombres de los campos y sin datos de la persona', async () => {
      const yo = persona();
      const id = await crear(yo, { canton: 'Machala' }, true);
      const lineas = async () => auditoria().find({ 'detalle.reporte_id': id }, { projection: { _id: 0, creado_en: 0 } }).sort({ creado_en: 1 }).toArray();

      await editar(id, yo, { tipo_criadero: 'TANQUE', ubicacion: { lat: -3.301, lng: -79.902 } }).expect(200);
      await editar(id, yo, { tipo_criadero: 'TANQUE', ubicacion: { lat: -3.301, lng: -79.902 } }).expect(200); // igual: no anota
      await api('delete', `${RUTA}/${id}/foto`, yo).expect(200);
      await anular(id, yo).expect(200);
      await anular(id, yo).expect(200); // ya estaba: no anota

      expect(await lineas()).toEqual([
        { accion: 'reporte.editado', detalle: { reporte_id: id, campos: ['tipo_criadero', 'ubicacion'] } },
        { accion: 'reporte.foto_quitada', detalle: { reporte_id: id } },
        { accion: 'reporte.anulado', detalle: { reporte_id: id, de: 'RECIBIDO' } },
      ]);
      expect(JSON.stringify(await lineas())).not.toMatch(/3\.301|79\.902|usuario|Machala/);
    });
  });
});
