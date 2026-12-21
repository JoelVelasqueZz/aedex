import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { Entorno, bearer, crearEntorno } from './entorno';

jest.setTimeout(240_000);

/** Revisión de reportes ciudadanos por supervisión (H5a). */
describe('revisión de reportes (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let foto: Buffer;

  beforeAll(async () => {
    entorno = await crearEntorno();
    app = await entorno.iniciar({ REPORTES_LIMITE_USUARIO_DIA: '1000', REPORTES_LIMITE_IP_DIA: '1000' });
    foto = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#0a7' } }).jpeg().toBuffer();
  });
  afterAll(() => entorno?.cerrar());

  const reportes = () => entorno.db.collection<any>('reportes_ciudadanos');
  const api = (metodo: 'get' | 'post' | 'put' | 'patch', ruta: string, rol: string, sub = '900') =>
    request(app.getHttpServer())[metodo](ruta).set('Authorization', bearer(rol, sub));
  const sup = (metodo: 'get' | 'patch', ruta: string, sub = '900') => api(metodo, ruta, 'SUPERVISOR', sub);
  const revisar = (id: string, cuerpo: object, sub = '900') => sup('patch', `/api/inspecciones/revision/${id}`, sub).send(cuerpo);

  /** Un reporte hecho por la API (como lo haría la app). */
  const crear = async (extra: Record<string, unknown> = {}, sub = '100', imagen?: Buffer) => {
    const id = randomUUID();
    const r = request(app.getHttpServer())
      .post('/api/inspecciones/reportes')
      .set('Authorization', bearer('CIUDADANO', sub))
      .field('datos', JSON.stringify({ id, tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 }, ...extra }));
    if (imagen) r.attach('foto', imagen, { filename: 'f.jpg', contentType: 'image/jpeg' });
    return { id, res: await r };
  };

  /** Un documento tal como lo guardaba la versión anterior: sin revision, canton ni publicar_foto. */
  const antiguo = async (extra: Record<string, unknown> = {}) => {
    const _id = randomUUID();
    await reportes().insertOne({
      _id, usuario_id: '100', tipo_criadero: 'TANQUE',
      ubicacion: { type: 'Point', coordinates: [-79.955, -3.258] },
      simulado: true, creado_en: new Date('2026-11-01T12:00:00Z'), ...extra,
    });
    return _id;
  };

  describe('compatibilidad con los reportes de antes', () => {
    it('un documento antiguo es válido, aparece como RECIBIDO y el ciudadano lo sigue viendo', async () => {
      const id = await antiguo();
      const mios = await api('get', '/api/inspecciones/reportes/mios', 'CIUDADANO', '100').expect(200);
      expect(mios.body.find((r: any) => r.id === id)).toMatchObject({ id, estado: 'RECIBIDO' });
      const lista = await sup('get', '/api/inspecciones/revision?estado=RECIBIDO&limite=100').expect(200);
      expect(lista.body.items.find((r: any) => r.id === id)).toMatchObject({ id, estado: 'RECIBIDO', tiene_foto: false });
    });

    it('el ciudadano puede seguir editando un reporte antiguo y el documento no gana campos', async () => {
      const id = await antiguo();
      await api('put', `/api/inspecciones/reportes/${id}`, 'CIUDADANO', '100')
        .send({ tipo_criadero: 'MACETA_O_FLORERO', ubicacion: { lat: -3.3, lng: -79.9 } })
        .expect(200);
      const doc = await reportes().findOne({ _id: id });
      expect(doc.tipo_criadero).toBe('MACETA_O_FLORERO');
      expect(Object.keys(doc).sort()).toEqual(['_id', 'creado_en', 'simulado', 'tipo_criadero', 'ubicacion', 'usuario_id']);
    });

    it('un reporte nuevo sin canton ni publicar_foto se guarda igual que antes', async () => {
      const { id, res } = await crear();
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ estado: 'RECIBIDO' });
      expect(Object.keys(await reportes().findOne({ _id: id })).sort()).toEqual(
        ['_id', 'creado_en', 'simulado', 'tipo_criadero', 'ubicacion', 'usuario_id'],
      );
    });

    it('la base acepta un documento antiguo y rechaza lo que no cabe en el esquema nuevo', async () => {
      await expect(antiguo()).resolves.toBeDefined();
      await expect(antiguo({ revision: { estado: 'ATENDIDO', revisor_id: '1', actualizado_en: new Date(), historial: [], extra: 1 } })).rejects.toThrow();
      await expect(antiguo({ revision: { estado: 'ATENDIDO', motivo: 'texto libre', revisor_id: '1', actualizado_en: new Date(), historial: [] } })).rejects.toThrow();
      await expect(antiguo({ canton: 'Quito' })).rejects.toThrow();
      await expect(antiguo({ publicar_foto: 'si' })).rejects.toThrow();
      await expect(antiguo({ otro_campo: 1 })).rejects.toThrow();
    });
  });

  describe('permisos', () => {
    const rutas: [string, string][] = [
      ['get', '/api/inspecciones/revision'],
      ['get', '/api/inspecciones/revision/resumen'],
      ['get', `/api/inspecciones/revision/${randomUUID()}/foto`],
      ['patch', `/api/inspecciones/revision/${randomUUID()}`],
    ];

    it.each(['CIUDADANO', 'TECNICO'])('%s recibe 403 en todas las rutas de revisión', async (rol) => {
      for (const [metodo, ruta] of rutas) {
        const r = await api(metodo as 'get', ruta, rol).send({ estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' });
        expect([ruta, r.status]).toEqual([ruta, 403]);
      }
    });

    it('sin token, 401', async () => {
      for (const [metodo, ruta] of rutas) {
        const r = await request(app.getHttpServer())[metodo as 'get'](ruta);
        expect([ruta, r.status]).toEqual([ruta, 401]);
      }
    });

    it.each(['SUPERVISOR', 'ADMIN'])('%s entra a la bandeja y al resumen', async (rol) => {
      await api('get', '/api/inspecciones/revision', rol).expect(200);
      await api('get', '/api/inspecciones/revision/resumen', rol).expect(200);
    });

    it('supervisión no entra a las rutas del ciudadano (sigue igual que antes)', async () => {
      await api('get', '/api/inspecciones/reportes/mios', 'SUPERVISOR').expect(403);
    });
  });

  describe('bandeja', () => {
    it('lista sin decir quién reportó, y filtra por estado, cantón y tipo', async () => {
      const a = await crear({ canton: 'Machala', tipo_criadero: 'TANQUE' }, '201');
      const b = await crear({ canton: 'Pasaje', tipo_criadero: 'LLANTA' }, '202');
      await revisar(b.id, { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' }).expect(200);

      const todos = await sup('get', '/api/inspecciones/revision?limite=100').expect(200);
      expect(JSON.stringify(todos.body)).not.toMatch(/usuario_id|"201"|"202"/);
      expect(todos.body.items.find((r: any) => r.id === a.id)).toMatchObject({ canton: 'Machala', estado: 'RECIBIDO' });

      const enRevision = await sup('get', '/api/inspecciones/revision?estado=EN_REVISION&limite=100').expect(200);
      expect(enRevision.body.items.map((r: any) => r.id)).toContain(b.id);
      expect(enRevision.body.items.map((r: any) => r.id)).not.toContain(a.id);

      const machala = await sup('get', '/api/inspecciones/revision?canton=Machala&tipo=TANQUE&limite=100').expect(200);
      expect(machala.body.items.every((r: any) => r.canton === 'Machala' && r.tipo_criadero === 'TANQUE')).toBe(true);
    });

    it('rechaza filtros inválidos y pagina con cursor, lo más reciente primero', async () => {
      await sup('get', '/api/inspecciones/revision?estado=NADA').expect(400);
      await sup('get', '/api/inspecciones/revision?canton=Quito').expect(400);
      await sup('get', '/api/inspecciones/revision?limite=1000').expect(400);
      await sup('get', '/api/inspecciones/revision?antes=ayer').expect(400);

      const primera = await sup('get', '/api/inspecciones/revision?limite=2').expect(200);
      expect(primera.body.items).toHaveLength(2);
      expect(primera.body.siguiente).toEqual(primera.body.items[1].creado_en);
      const segunda = await sup('get', `/api/inspecciones/revision?limite=2&antes=${primera.body.siguiente}`).expect(200);
      const ids = [...primera.body.items, ...segunda.body.items].map((r: any) => r.id);
      expect(new Set(ids).size).toBe(ids.length);
      const fechas = [...primera.body.items, ...segunda.body.items].map((r: any) => r.creado_en);
      expect([...fechas].sort().reverse()).toEqual(fechas);
    });
  });

  describe('cambio de estado', () => {
    it('RECIBIDO → EN_REVISION → ATENDIDO deja el historial y el ciudadano ve el estado', async () => {
      const { id } = await crear({}, '301');
      const en = await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' }, '55').expect(200);
      expect(en.body).toMatchObject({ estado: 'EN_REVISION', revisor_id: '55' });
      expect(en.body.motivo).toBeUndefined();
      const fin = await revisar(id, { estado_esperado: 'EN_REVISION', estado: 'ATENDIDO', motivo: 'VISITADO' }, '56').expect(200);
      expect(fin.body).toMatchObject({ estado: 'ATENDIDO', motivo: 'VISITADO', revisor_id: '56' });

      const doc = await reportes().findOne({ _id: id });
      expect(doc.revision.historial.map((h: any) => [h.estado, h.revisor_id])).toEqual([['EN_REVISION', '55'], ['ATENDIDO', '56']]);
      const mio = (await api('get', '/api/inspecciones/reportes/mios', 'CIUDADANO', '301').expect(200)).body.find((r: any) => r.id === id);
      expect(mio).toMatchObject({ estado: 'ATENDIDO', motivo: 'VISITADO' });
      expect(JSON.stringify(mio)).not.toMatch(/revisor|historial/);
    });

    it('los motivos son solo los predefinidos de cada estado: nada de texto libre', async () => {
      const { id } = await crear({}, '302');
      const malo = async (cuerpo: object) => (await revisar(id, { estado_esperado: 'RECIBIDO', ...cuerpo })).status;
      expect(await malo({ estado: 'DESCARTADO' })).toBe(400); // falta el motivo
      expect(await malo({ estado: 'DESCARTADO', motivo: 'No me gustó la foto' })).toBe(400); // texto libre
      expect(await malo({ estado: 'DESCARTADO', motivo: 'VISITADO' })).toBe(400); // motivo de otro estado
      expect(await malo({ estado: 'POR_CORREGIR', motivo: 'DUPLICADO' })).toBe(400);
      expect(await malo({ estado: 'EN_REVISION', motivo: 'DUPLICADO' })).toBe(400); // este estado no lleva motivo
      expect(await malo({ estado: 'ATENDIDO', motivo: '' })).toBe(400);
      expect(await malo({ estado: 'NADA', motivo: 'DUPLICADO' })).toBe(400);
      expect(await malo({ estado: 'DESCARTADO', motivo: 'DUPLICADO', extra: 1 })).toBe(400);
      expect((await reportes().findOne({ _id: id })).revision).toBeUndefined();
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'DESCARTADO', motivo: 'FOTO_NO_CLARA' }).expect(200);
    });

    it('solo permite las transiciones definidas; ATENDIDO y DESCARTADO son finales', async () => {
      const { id } = await crear({}, '303');
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'RECIBIDO' }).expect(409);
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'DESCARTADO', motivo: 'NO_ES_CRIADERO' }).expect(200);
      for (const a of ['EN_REVISION', 'RECIBIDO', 'POR_CORREGIR']) {
        const body: any = { estado_esperado: 'DESCARTADO', estado: a, ...(a === 'POR_CORREGIR' && { motivo: 'TIPO_NO_COINCIDE' }) };
        expect([a, (await revisar(id, body)).status]).toEqual([a, 409]);
      }
    });

    it('un reporte inexistente o con id mal escrito responde 404', async () => {
      await revisar(randomUUID(), { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' }).expect(404);
      await revisar('no-es-uuid', { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' }).expect(404);
    });

    it('si dos personas cambian a la vez, solo una gana y la otra recibe 409 con el estado actual', async () => {
      const { id } = await crear({}, '304');
      const [x, y] = await Promise.all([
        revisar(id, { estado_esperado: 'RECIBIDO', estado: 'ATENDIDO', motivo: 'VISITADO' }, '61'),
        revisar(id, { estado_esperado: 'RECIBIDO', estado: 'DESCARTADO', motivo: 'DUPLICADO' }, '62'),
      ]);
      expect([x.status, y.status].sort()).toEqual([200, 409]);
      const perdedor = x.status === 409 ? x : y;
      expect(['ATENDIDO', 'DESCARTADO']).toContain(perdedor.body.estado_actual);
      const doc = await reportes().findOne({ _id: id });
      expect(doc.revision.historial).toHaveLength(1);
      expect(doc.revision.estado).toBe(perdedor.body.estado_actual);
    });

    it('con un estado esperado desactualizado responde 409 y no cambia nada', async () => {
      const { id } = await crear({}, '305');
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' }).expect(200);
      const r = await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'ATENDIDO', motivo: 'VISITADO' }, '70').expect(409);
      expect(r.body.estado_actual).toBe('EN_REVISION');
      expect((await reportes().findOne({ _id: id })).revision.estado).toBe('EN_REVISION');
    });

    it('el historial guarda solo los últimos 20 cambios y el documento sigue siendo válido', async () => {
      const { id } = await crear({}, '306');
      let actual = 'RECIBIDO';
      for (let i = 0; i < 25; i++) {
        const siguiente = actual === 'RECIBIDO' ? 'EN_REVISION' : 'RECIBIDO';
        await revisar(id, { estado_esperado: actual, estado: siguiente }).expect(200);
        actual = siguiente;
      }
      const { revision } = await reportes().findOne({ _id: id });
      expect(revision.historial).toHaveLength(20);
      expect(revision.estado).toBe(actual);
    });
  });

  describe('lo que puede hacer quien reportó', () => {
    it('corregir un reporte POR_CORREGIR lo devuelve a RECIBIDO y borra el motivo', async () => {
      const { id } = await crear({ canton: 'Machala' }, '401');
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'POR_CORREGIR', motivo: 'UBICACION_DUDOSA' }).expect(200);
      const antes = (await api('get', '/api/inspecciones/reportes/mios', 'CIUDADANO', '401').expect(200)).body[0];
      expect(antes).toMatchObject({ estado: 'POR_CORREGIR', motivo: 'UBICACION_DUDOSA' });

      const res = await api('put', `/api/inspecciones/reportes/${id}`, 'CIUDADANO', '401')
        .send({ tipo_criadero: 'TANQUE', ubicacion: { lat: -3.3, lng: -79.9 }, canton: 'Pasaje' })
        .expect(200);
      expect(res.body).toMatchObject({ estado: 'RECIBIDO', tipo_criadero: 'TANQUE', canton: 'Pasaje' });
      expect(res.body.motivo).toBeUndefined();
      const { revision } = await reportes().findOne({ _id: id });
      expect(revision.motivo).toBeUndefined();
      expect(revision.historial.map((h: any) => h.estado)).toEqual(['POR_CORREGIR', 'RECIBIDO']);
      expect(revision.historial[1].revisor_id).toBeNull();
    });

    it.each([
      ['ATENDIDO', 'VISITADO'],
      ['DESCARTADO', 'DUPLICADO'],
    ])('un reporte %s ya no se puede cambiar: PUT responde 409 y no toca el documento', async (estado, motivo) => {
      const { id } = await crear({}, '402');
      await revisar(id, { estado_esperado: 'RECIBIDO', estado, motivo }).expect(200);
      const antes = await reportes().findOne({ _id: id });
      await api('put', `/api/inspecciones/reportes/${id}`, 'CIUDADANO', '402')
        .send({ tipo_criadero: 'OTRO', ubicacion: { lat: 0, lng: 0 } })
        .expect(409);
      expect(await reportes().findOne({ _id: id })).toEqual(antes);
    });

    it('un reporte EN_REVISION o RECIBIDO sí se puede corregir sin cambiar su estado', async () => {
      const { id } = await crear({}, '403');
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' }).expect(200);
      const r = await api('put', `/api/inspecciones/reportes/${id}`, 'CIUDADANO', '403')
        .send({ tipo_criadero: 'CANALETA', ubicacion: { lat: -3.3, lng: -79.9 } })
        .expect(200);
      expect(r.body.estado).toBe('EN_REVISION');
    });

    it('el reporte ajeno sigue respondiendo 404 y no 409', async () => {
      const { id } = await crear({}, '404');
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'ATENDIDO', motivo: 'VISITADO' }).expect(200);
      await api('put', `/api/inspecciones/reportes/${id}`, 'CIUDADANO', '999')
        .send({ tipo_criadero: 'OTRO', ubicacion: { lat: 0, lng: 0 } })
        .expect(404);
    });

    it('canton se elige de la lista de 14 y publicar_foto es un booleano', async () => {
      const ok = await crear({ canton: 'Marcabelí', publicar_foto: false }, '405');
      expect(ok.res.status).toBe(201);
      expect(ok.res.body).toMatchObject({ canton: 'Marcabelí', publicar_foto: false });
      for (const malo of [{ canton: 'Quito' }, { canton: 'machala' }, { publicar_foto: 'no' }, { publicar_foto: 0 }]) {
        expect([malo, (await crear(malo, '405')).res.status]).toEqual([malo, 400]);
      }
    });
  });

  describe('foto', () => {
    it('quien revisa la ve siempre, también con «No publicar mi foto», y queda auditado', async () => {
      const { id } = await crear({ publicar_foto: false }, '501', foto);
      const r = await sup('get', `/api/inspecciones/revision/${id}/foto`).buffer().parse((res, cb) => {
        const trozos: Buffer[] = [];
        res.on('data', (t: Buffer) => trozos.push(t));
        res.on('end', () => cb(null, Buffer.concat(trozos)));
      });
      expect(r.status).toBe(200);
      expect(r.headers['content-type']).toMatch(/image\/jpeg/);
      expect((await sharp(r.body).metadata()).format).toBe('jpeg');
      expect(await entorno.db.collection('auditoria').countDocuments({ accion: 'reporte.foto_vista', 'detalle.reporte_id': id })).toBe(1);
    });

    it('sin foto o sin reporte, 404', async () => {
      const { id } = await crear({}, '502');
      await sup('get', `/api/inspecciones/revision/${id}/foto`).expect(404);
      await sup('get', `/api/inspecciones/revision/${randomUUID()}/foto`).expect(404);
      await sup('get', '/api/inspecciones/revision/no-es-uuid/foto').expect(404);
    });
  });

  describe('resumen', () => {
    it('cuenta por estado (todos aparecen, también con 0), tipo, cantón y día', async () => {
      const { id } = await crear({ canton: 'Zaruma', tipo_criadero: 'CANALETA' }, '601');
      await revisar(id, { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' }).expect(200);
      await antiguo({ creado_en: new Date(Date.now() - 5 * 24 * 3600 * 1000) });

      const r = (await sup('get', '/api/inspecciones/revision/resumen').expect(200)).body;
      expect(Object.keys(r.por_estado).sort()).toEqual(['ATENDIDO', 'DESCARTADO', 'EN_REVISION', 'POR_CORREGIR', 'RECIBIDO']);
      expect(r.total).toBe(Object.values<number>(r.por_estado).reduce((a, b) => a + b, 0));
      expect(r.total).toBe(await reportes().countDocuments());
      expect(r.por_estado.EN_REVISION).toBeGreaterThanOrEqual(1);
      expect(r.por_canton.Zaruma).toBeGreaterThanOrEqual(1);
      expect(Object.keys(r.por_canton)).toHaveLength(15); // 14 cantones y SIN_DATO
      expect(r.por_tipo.CANALETA).toBeGreaterThanOrEqual(1);
      expect(r.por_dia).toHaveLength(14);
      expect(r.por_dia.reduce((a: number, d: any) => a + d.n, 0)).toBeGreaterThanOrEqual(2);
      expect(r.ultimos_7_dias).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(r)).not.toMatch(/usuario_id/);
    });

    it('cuenta los recibidos hace más de 48 horas sin revisar (los antiguos sin revision también)', async () => {
      const antes = (await sup('get', '/api/inspecciones/revision/resumen').expect(200)).body.sin_revisar_mas_de_48h;
      await antiguo({ creado_en: new Date(Date.now() - 4 * 24 * 3600 * 1000) });
      const despues = (await sup('get', '/api/inspecciones/revision/resumen').expect(200)).body.sin_revisar_mas_de_48h;
      expect(despues).toBe(antes + 1);
    });
  });
});
