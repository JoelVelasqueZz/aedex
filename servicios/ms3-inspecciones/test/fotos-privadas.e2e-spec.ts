import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { Entorno, bearer, crearEntorno, eventualmente } from './entorno';
import { publicarTag } from './eventos-tags';
import { FIRMA_BUENA, tagFalso } from './tag-falso';

jest.setTimeout(240_000);

/** Quién puede abrir cada foto, en grande y en miniatura. */
describe('fotos: miniaturas y permisos (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let tag: Awaited<ReturnType<typeof tagFalso>>;
  let grande: Buffer;
  const trampa = randomUUID();
  const otra = randomUUID();
  let visita: { id: string; fotos: string[] };
  let reporte: string;

  const get = (ruta: string, rol?: string, sub?: string) => {
    const r = request(app.getHttpServer()).get(ruta);
    return rol ? r.set('Authorization', bearer(rol, sub)) : r;
  };
  const visitar = async (objeto_id: string, sub: string, foto?: Buffer) => {
    const r = request(app.getHttpServer())
      .post('/api/inspecciones')
      .set('Authorization', bearer('TECNICO', sub))
      .field('datos', JSON.stringify({
        id: randomUUID(), objeto_id, firma: FIRMA_BUENA, canal: 'QR', timestamp: new Date().toISOString(),
        gps: { lat: -3.2581, lng: -79.9554, precision: 8 }, formulario: { estado: 'CON_AGUA', huevos: 3 },
      }));
    if (foto) r.attach('fotos', foto, { filename: 'f.jpg', contentType: 'image/jpeg' });
    return (await r.expect(201)).body as { id: string; fotos: string[] };
  };

  beforeAll(async () => {
    entorno = await crearEntorno();
    tag = await tagFalso();
    app = await entorno.iniciar({ TAG_SERVICE_URL: tag.url, OUTBOX_MS: '600000' });
    for (const id of [trampa, otra]) await publicarTag(entorno.redis, id);
    await eventualmente(async () => expect(await entorno.db.collection('trampas').countDocuments()).toBe(2));
    grande = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#0a7' } }).jpeg().toBuffer();
    visita = await visitar(trampa, '7', grande);
    await visitar(trampa, '7');
    await visitar(otra, '7', grande);
    await visitar(trampa, '8', grande);
    reporte = randomUUID();
    await request(app.getHttpServer())
      .post('/api/inspecciones/reportes')
      .set('Authorization', bearer('CIUDADANO', '100'))
      .field('datos', JSON.stringify({ id: reporte, tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 } }))
      .attach('foto', grande, { filename: 'f.jpg', contentType: 'image/jpeg' })
      .expect(201);
  });
  afterAll(async () => {
    await entorno?.cerrar();
    await tag?.cerrar();
  });

  const ruta = (extra = '') => `/api/inspecciones/${visita.id}/fotos/${visita.fotos[0]}${extra}`;

  it('la miniatura es un JPEG pequeño y la completa no cambia', async () => {
    const mini = await get(ruta('?mini=true'), 'TECNICO', '7').expect(200).expect('Content-Type', 'image/jpeg');
    const completa = await get(ruta(), 'TECNICO', '7').expect(200);
    const [a, b] = await Promise.all([mini, completa].map((r) => sharp(r.body).metadata()));
    expect([a.format, a.width, a.height]).toEqual(['jpeg', 320, 240]);
    expect([b.width, b.height]).toEqual([1600, 1200]);
    expect(mini.body.length).toBeLessThan(completa.body.length);
  });

  it('una foto más pequeña que la miniatura no se agranda', async () => {
    const chica = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#0a7' } }).jpeg().toBuffer();
    const v = await visitar(otra, '9', chica);
    const r = await get(`/api/inspecciones/${v.id}/fotos/${v.fotos[0]}?mini=true`, 'TECNICO', '9').expect(200);
    expect((await sharp(r.body).metadata()).width).toBe(64);
  });

  it.each(['', '?mini=true'])('sin sesión, 401 (%s)', async (extra) => {
    await get(ruta(extra)).expect(401);
  });

  it.each(['', '?mini=true'])('un técnico no abre la foto de otro (%s)', async (extra) => {
    await get(ruta(extra), 'TECNICO', '8').expect(404);
    await get(ruta(extra), 'SUPERVISOR', '900').expect(200);
    await get(ruta(extra), 'ADMIN', '1').expect(200);
  });

  it.each(['', '?mini=true'])('la ciudadanía no abre fotos de visitas (%s)', async (extra) => {
    await get(ruta(extra), 'CIUDADANO', '7').expect(403);
  });

  it('un valor raro en mini se rechaza', async () => {
    await get(ruta('?mini=quizas'), 'TECNICO', '7').expect(400);
  });

  it('la foto de un reporte es de su autor y de supervisión; nadie más', async () => {
    await get(`/api/inspecciones/reportes/${reporte}/foto`).expect(401);
    await get(`/api/inspecciones/revision/${reporte}/foto`).expect(401);
    await get(`/api/inspecciones/reportes/${reporte}/foto`, 'CIUDADANO', '101').expect(404);
    await get(`/api/inspecciones/reportes/${reporte}/foto`, 'TECNICO', '7').expect(403);
    await get(`/api/inspecciones/revision/${reporte}/foto`, 'TECNICO', '7').expect(403);
    await get(`/api/inspecciones/reportes/${reporte}/foto`, 'CIUDADANO', '100').expect(200);
  });

  it('abrir la foto de un reporte deja un solo registro de auditoría', async () => {
    const vistas = () => entorno.db.collection('auditoria').countDocuments({ accion: 'reporte.foto_vista', 'detalle.reporte_id': reporte });
    const antes = await vistas();
    await get(`/api/inspecciones/revision/${reporte}/foto`, 'SUPERVISOR', '900').expect(200);
    expect(await vistas()).toBe(antes + 1);
  });

  it('ninguna foto queda guardada en el navegador', async () => {
    const rutas: [string, string, string][] = [
      [ruta(), 'TECNICO', '7'], [ruta('?mini=true'), 'TECNICO', '7'],
      [`/api/inspecciones/reportes/${reporte}/foto`, 'CIUDADANO', '100'],
      [`/api/inspecciones/revision/${reporte}/foto`, 'SUPERVISOR', '900'],
    ];
    for (const [r, rol, sub] of rutas) await get(r, rol, sub).expect(200).expect('Cache-Control', 'no-store');
  });

  it('con_foto lista solo las que tienen, junto con los demás filtros', async () => {
    const todas = await get('/api/inspecciones?con_foto=true', 'SUPERVISOR', '900').expect(200);
    expect(todas.body.every((v: any) => v.fotos.length > 0)).toBe(true);
    expect(Number(todas.headers['x-total-count'])).toBe(4);
    const mias = await get(`/api/inspecciones?con_foto=true&mias=true&objeto_id=${trampa}`, 'TECNICO', '7').expect(200);
    expect(mias.body.map((v: any) => v.id)).toEqual([visita.id]);
    expect(mias.headers['x-total-count']).toBe('1');
    await get('/api/inspecciones?con_foto=false', 'SUPERVISOR', '900').expect(400);
  });
});
