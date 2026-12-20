import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { Auditoria, Inspeccion } from '../src/dominio';
import { Entorno, bearer, crearEntorno, eventualmente } from './entorno';
import { publicarTag } from './eventos-tags';
import { FIRMA_BUENA, tagFalso } from './tag-falso';

jest.setTimeout(240_000);

let JPEG: Buffer;
const GPS = { lat: -3.2581, lng: -79.9554, precision: 8 };

describe('inspecciones (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let tag: Awaited<ReturnType<typeof tagFalso>>;
  const trampa = randomUUID();
  const inactiva = randomUUID();

  beforeAll(async () => {
    // Una imagen real: el servicio la vuelve a codificar antes de guardarla
    JPEG = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#0a7' } }).jpeg().toBuffer();
    entorno = await crearEntorno();
    tag = await tagFalso();
    // OUTBOX_MS alto: así se prueba que publica el change stream y no el barrido
    app = await entorno.iniciar({ TAG_SERVICE_URL: tag.url, OUTBOX_MS: '600000' });
    await publicarTag(entorno.redis, trampa);
    await publicarTag(entorno.redis, inactiva, { estado: 'INACTIVO' });
    await eventualmente(async () => expect(await entorno.db.collection('trampas').countDocuments()).toBe(2));
  });
  afterAll(async () => {
    await entorno?.cerrar();
    await tag?.cerrar();
  });

  const datos = (extra: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    objeto_id: trampa,
    firma: FIRMA_BUENA,
    canal: 'QR',
    timestamp: new Date().toISOString(),
    gps: GPS,
    formulario: { estado: 'CON_AGUA', huevos: 37, observaciones: 'paleta cambiada' },
    capturada_offline: false,
    ...extra,
  });

  const enviar = (d: unknown, foto?: { bytes: Buffer; tipo: string }, rol = 'TECNICO', servidor = app) => {
    const r = request(servidor.getHttpServer())
      .post('/api/inspecciones')
      .set('Authorization', bearer(rol))
      .field('datos', typeof d === 'string' ? d : JSON.stringify(d));
    return foto ? r.attach('foto', foto.bytes, { filename: 'foto.jpg', contentType: foto.tipo }) : r;
  };
  const inspecciones = () => entorno.db.collection<Inspeccion>('inspecciones');
  const fotos = () => entorno.db.collection('fs.files').countDocuments();
  const eventos = async () =>
    (await entorno.redis.xrange('eventos:inspecciones', '-', '+')).map(([, c]) => {
      const o: Record<string, string> = {};
      for (let i = 0; i < c.length; i += 2) o[c[i]] = c[i + 1];
      return o;
    });

  it('registra la inspección con foto, auditoría y evento inspection.created', async () => {
    const d = datos();
    const res = await enviar(d, { bytes: JPEG, tipo: 'image/jpeg' }).expect(201);
    expect(res.body).toMatchObject({ id: d.id, zona_id: 'z-centro', tipo: 'OVITRAMPA', tecnico_id: 7 });
    expect(tag.estado.ultimaAutorizacion).toMatch(/^Bearer /);

    const doc = (await inspecciones().findOne({ _id: d.id }))!;
    expect(doc).toMatchObject({
      objeto_id: trampa,
      canal: 'QR',
      gps: { type: 'Point', coordinates: [GPS.lng, GPS.lat] },
      validacion: { firma_ok: true, manual: false, en_geocerca: true },
      formulario: d.formulario,
      capturada_offline: false,
    });
    expect(doc.fotos).toHaveLength(1);
    expect(await fotos()).toBe(1);

    await eventualmente(async () => {
      expect(await eventos()).toContainEqual({
        evento: 'inspection.created',
        inspeccion_id: d.id,
        objeto_id: trampa,
        zona_id: 'z-centro',
        tipo: 'OVITRAMPA',
        huevos: '37',
        timestamp: d.timestamp,
      });
      expect((await inspecciones().findOne({ _id: d.id }))?.sincronizado).toBe(true);
    });
    expect(
      await entorno.db.collection<Auditoria>('auditoria').findOne({ inspeccion_id: d.id }),
    ).toMatchObject({ accion: 'inspeccion.creada', usuario_id: 7 });

    const foto = await request(app.getHttpServer())
      .get(`/api/inspecciones/${d.id}/fotos/${doc.fotos[0]}`)
      .set('Authorization', bearer('SUPERVISOR'))
      .expect(200)
      .expect('Content-Type', 'image/jpeg');
    const descargada = await sharp(Buffer.from(foto.body)).metadata();
    expect([descargada.format, descargada.width, descargada.height, descargada.exif]).toEqual(['jpeg', 8, 8, undefined]);
    const lista = await request(app.getHttpServer())
      .get(`/api/inspecciones?objeto_id=${trampa}`)
      .set('Authorization', bearer('TECNICO'))
      .expect(200);
    expect(lista.body.map((i: { id: string }) => i.id)).toContain(d.id);
  });

  it('un reenvío con el mismo id no duplica documento, foto ni evento', async () => {
    const d = datos();
    await enviar(d, { bytes: JPEG, tipo: 'image/jpeg' }).expect(201);
    const antes = await fotos();
    const repetida = await enviar(d, { bytes: JPEG, tipo: 'image/jpeg' }).expect(200);
    expect(repetida.body.id).toBe(d.id);
    expect(await inspecciones().countDocuments({ _id: d.id })).toBe(1);
    expect(await fotos()).toBe(antes);
    await eventualmente(async () => expect((await eventos()).filter((e) => e.inspeccion_id === d.id)).toHaveLength(1));
  });

  it('dos envíos simultáneos dejan un solo documento y ninguna foto huérfana', async () => {
    const d = datos();
    const antes = await fotos();
    const res = await Promise.all([
      enviar(d, { bytes: JPEG, tipo: 'image/jpeg' }),
      enviar(d, { bytes: JPEG, tipo: 'image/jpeg' }),
    ]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await inspecciones().countDocuments({ _id: d.id })).toBe(1);
    expect(await fotos()).toBe(antes + 1);
  });

  it('el canal MANUAL no necesita firma pero sí geocerca', async () => {
    const d = datos({ canal: 'MANUAL', firma: undefined, capturada_offline: true });
    const res = await enviar(d).expect(201);
    expect(res.body.validacion).toMatchObject({ firma_ok: false, manual: true, en_geocerca: true });
    expect(res.body.fotos).toEqual([]);
    await enviar(datos({ canal: 'MANUAL', firma: undefined, gps: { lat: -3.27, lng: -79.9554 } })).expect(422);
  });

  it.each([
    ['sin firma en QR', { firma: undefined }, 400],
    ['con firma inválida', { firma: 'falsa' }, 403],
    ['a más de 30 m', { gps: { lat: -3.2586, lng: -79.9554 } }, 422],
    ['con fecha futura', { timestamp: new Date(Date.now() + 3_600_000).toISOString() }, 422],
    ['demasiado antigua', { timestamp: new Date(Date.now() - 8 * 86_400_000).toISOString() }, 422],
    ['de una trampa desconocida', { objeto_id: randomUUID() }, 409],
    ['de una trampa inactiva', { objeto_id: inactiva }, 409],
    ['con huevos negativos', { formulario: { estado: 'SECA', huevos: -1 } }, 400],
    ['con campos de más', { sorpresa: true }, 400],
  ])('rechaza una inspección %s', async (_nombre, extra, codigo) => {
    const d = datos(extra);
    await enviar(d, { bytes: JPEG, tipo: 'image/jpeg' }).expect(codigo);
    expect(await inspecciones().countDocuments({ _id: d.id })).toBe(0);
  });

  it('deja en auditoría el motivo de un rechazo', async () => {
    const d = datos({ firma: 'falsa' });
    await enviar(d).expect(403);
    expect(await entorno.db.collection<Auditoria>('auditoria').findOne({ inspeccion_id: d.id })).toMatchObject({
      accion: 'inspeccion.rechazada',
      detalle: { status: 403 },
    });
  });

  it('comprueba el contenido real de la foto, no solo el MIME', async () => {
    const antes = await fotos();
    await enviar(datos(), { bytes: Buffer.from('soy un texto renombrado a .jpg'), tipo: 'image/jpeg' }).expect(400);
    await enviar(datos(), { bytes: JPEG, tipo: 'image/png' }).expect(400);
    await enviar(datos(), { bytes: Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]), tipo: 'image/jpeg' }).expect(413);
    expect(await fotos()).toBe(antes);
  });

  const conFotos = (d: unknown, partes: [campo: string, bytes: Buffer][]) =>
    partes.reduce(
      (r, [campo, bytes]) => r.attach(campo, bytes, { filename: 'foto.jpg', contentType: 'image/jpeg' }),
      enviar(d),
    );

  it('guarda hasta 4 fotos en el campo fotos, cada una descargable', async () => {
    const antes = await fotos();
    const d = datos();
    const res = await conFotos(d, [1, 2, 3, 4].map(() => ['fotos', JPEG])).expect(201);
    expect(res.body.fotos).toHaveLength(4);
    expect(await fotos()).toBe(antes + 4);
    for (const fotoId of res.body.fotos) {
      await request(app.getHttpServer())
        .get(`/api/inspecciones/${d.id}/fotos/${fotoId}`)
        .set('Authorization', bearer('SUPERVISOR'))
        .expect(200);
    }
  });

  it('con más de 4 fotos o una que no es imagen no guarda ninguna', async () => {
    const antes = await fotos();
    await conFotos(datos(), [1, 2, 3, 4, 5].map(() => ['fotos', JPEG])).expect(400);
    await conFotos(datos(), [['foto', JPEG], ...[1, 2, 3, 4].map(() => ['fotos', JPEG] as [string, Buffer])]).expect(400);
    await conFotos(datos(), [['fotos', JPEG], ['fotos', Buffer.from('no soy una imagen')]]).expect(400);
    expect(await fotos()).toBe(antes);
  });

  it.each([0, 1, 2, 3])('con tipo o tamaño inválido en la foto %i no guarda ninguna', async (i) => {
    const antes = await fotos();
    const cuatroCon = (mala: Buffer) => [0, 1, 2, 3].map((j) => ['fotos', j === i ? mala : JPEG] as [string, Buffer]);
    const enorme = Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]);
    await conFotos(datos(), cuatroCon(Buffer.from('no soy una imagen'))).expect(400);
    await conFotos(datos(), cuatroCon(enorme)).expect(413);
    expect(await fotos()).toBe(antes);
  });

  it('rechaza un JSON roto y exige token y rol de campo', async () => {
    await enviar('{no es json').expect(400);
    await request(app.getHttpServer()).post('/api/inspecciones').expect(401);
    await enviar(datos(), undefined, 'CIUDADANO').expect(403);
  });

  it('responde 503 si tag-service no contesta, para que la app reintente', async () => {
    tag.estado.caido = true;
    const d = datos();
    await enviar(d).expect(503);
    tag.estado.caido = false;
    await enviar(d).expect(201);
  });

  it('pagina y filtra el listado; sin parámetros responde como antes', async () => {
    const base = (await inspecciones().findOne({}))!;
    const ids = [1, 2, 3, 4, 5].map(() => randomUUID());
    await inspecciones().insertMany(
      ids.map((_id, i) => ({
        ...base,
        _id,
        fotos: [],
        zona_id: 'z-paginas',
        tipo: i === 0 ? ('VIVIENDA' as const) : ('OVITRAMPA' as const),
        timestamp: new Date(`2026-01-0${i + 1}T12:00:00Z`),
        sincronizado: true,
      })),
    );
    const listar = (consulta: string) =>
      request(app.getHttpServer())
        .get(`/api/inspecciones?zona_id=z-paginas${consulta}`)
        .set('Authorization', bearer('SUPERVISOR'));
    const idsDe = (cuerpo: { id: string }[]) => cuerpo.map((i) => i.id);

    const todas = await listar('').expect(200).expect('X-Total-Count', '5');
    expect(idsDe(todas.body)).toEqual([...ids].reverse());

    const segunda = await listar('&tamano=2&pagina=2').expect(200).expect('X-Total-Count', '5');
    expect(idsDe(segunda.body)).toEqual([ids[2], ids[1]]);

    await listar('&tipo=VIVIENDA').expect(200).expect('X-Total-Count', '1');
    const rango = await listar('&desde=2026-01-02T00:00:00Z&hasta=2026-01-04T00:00:00Z').expect(200);
    expect(idsDe(rango.body)).toEqual([ids[2], ids[1]]);

    for (const mala of ['&tamano=0', '&tamano=101', '&pagina=0', '&pagina=x', '&desde=ayer', '&tipo=OTRO']) {
      await listar(mala).expect(400);
    }
  });

  it('«mias» y el resumen solo cuentan lo del técnico que pregunta', async () => {
    const base = (await inspecciones().findOne({}))!;
    const de = (tecnico_id: number, huevos: number, hace = 0) => ({
      ...base,
      _id: randomUUID(),
      tecnico_id,
      fotos: [],
      sincronizado: true,
      formulario: { estado: huevos ? ('CON_AGUA' as const) : ('SECA' as const), huevos },
      timestamp: new Date(Date.now() - hace * 86_400_000),
    });
    const mias = [de(501, 10), de(501, 0), de(501, 5, 40)];
    await inspecciones().insertMany([...mias, de(502, 99)]);
    const pedir = (ruta: string, sub = '501', rol = 'TECNICO') =>
      request(app.getHttpServer()).get(`/api/inspecciones${ruta}`).set('Authorization', bearer(rol, sub));

    const lista = await pedir('?mias=true').expect(200).expect('X-Total-Count', '3');
    expect(lista.body.map((i: { id: string }) => i.id).sort()).toEqual(mias.map((i) => i._id).sort());
    await pedir('?mias=si').expect(400);

    const resumen = await pedir('/mias/resumen').expect(200);
    expect(resumen.body).toEqual({ hoy: 2, semana: 2, total: 3, positivas: 2, huevos: 15 });
    const vacio = await pedir('/mias/resumen', '999').expect(200);
    expect(vacio.body).toEqual({ hoy: 0, semana: 0, total: 0, positivas: 0, huevos: 0 });
    await pedir('/mias/resumen', '501', 'CIUDADANO').expect(403);
  });

  it('el rol decide qué se ve: el técnico solo lo suyo, supervisor y admin todo', async () => {
    const base = (await inspecciones().findOne({}))!;
    const foto = await request(app.getHttpServer())
      .post('/api/inspecciones')
      .set('Authorization', bearer('TECNICO', '602'))
      .field('datos', JSON.stringify(datos()))
      .attach('foto', JPEG, { filename: 'foto.jpg', contentType: 'image/jpeg' })
      .expect(201);
    const mia = { ...base, _id: randomUUID(), tecnico_id: 601, zona_id: 'z-rol', fotos: [], sincronizado: true };
    const ajena = { ...mia, _id: randomUUID(), tecnico_id: 602 };
    await inspecciones().insertMany([mia, ajena]);
    const ver = (rol: string, sub: string, consulta = '') =>
      request(app.getHttpServer())
        .get(`/api/inspecciones?zona_id=z-rol${consulta}`)
        .set('Authorization', bearer(rol, sub))
        .expect(200);
    const ids = (r: { body: { id: string }[] }) => r.body.map((i) => i.id).sort();

    const delTecnico = await ver('TECNICO', '601');
    expect(ids(delTecnico)).toEqual([mia._id]);
    expect(delTecnico.headers['x-total-count']).toBe('1');
    for (const falso of ['tecnico_id=602', 'tecnico=602', 'usuario_id=602', 'sub=602', 'mias=true&tecnico_id=602']) {
      expect(ids(await ver('TECNICO', '601', `&${falso}`))).toEqual([mia._id]);
    }

    for (const rol of ['SUPERVISOR', 'ADMIN']) {
      expect(ids(await ver(rol, '1'))).toEqual([mia._id, ajena._id].sort());
      expect(ids(await ver(rol, '1', '&tecnico_id=602'))).toEqual([mia._id, ajena._id].sort());
    }

    // Las fotos siguen la misma regla que la inspección
    const ruta = `/api/inspecciones/${foto.body.id}/fotos/${foto.body.fotos[0]}`;
    const pedirFoto = (rol: string, sub: string) =>
      request(app.getHttpServer()).get(ruta).set('Authorization', bearer(rol, sub));
    await pedirFoto('TECNICO', '601').expect(404);
    await pedirFoto('TECNICO', '602').expect(200);
    await pedirFoto('SUPERVISOR', '1').expect(200);
  });

  it('al arrancar publica las inspecciones que quedaron sin evento', async () => {
    await app.close();
    const id = randomUUID();
    const doc = (await inspecciones().findOne({}))!;
    await inspecciones().insertOne({ ...doc, _id: id, fotos: [], sincronizado: false });

    app = await entorno.iniciar();
    await eventualmente(async () => {
      expect((await eventos()).filter((e) => e.inspeccion_id === id)).toHaveLength(1);
      expect((await inspecciones().findOne({ _id: id }))?.sincronizado).toBe(true);
    });
  });
});
