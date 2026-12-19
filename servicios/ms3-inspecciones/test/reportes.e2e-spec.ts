import { ConsoleLogger, INestApplication, Logger } from '@nestjs/common';
import { ObjectId, GridFSBucket } from 'mongodb';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { cargarConfig } from '../src/config';
import { Entorno, JWT_SECRET, bearer, crearEntorno } from './entorno';

jest.setTimeout(240_000);

describe('reportes ciudadanos (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let limitada: INestApplication;
  let foto: Buffer;

  beforeAll(async () => {
    entorno = await crearEntorno();
    app = await entorno.iniciar({ REPORTES_LIMITE_USUARIO_DIA: '1000', REPORTES_LIMITE_IP_DIA: '1000' });
    limitada = await entorno.iniciar({ REPORTES_LIMITE_USUARIO_DIA: '3', REPORTES_LIMITE_IP_DIA: '5' });
    foto = await sharp({ create: { width: 40, height: 20, channels: 3, background: '#0a7' } }).jpeg().toBuffer();
  });
  afterAll(() => entorno?.cerrar());

  const datos = (extra: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    tipo_criadero: 'LLANTA',
    ubicacion: { lat: -3.258149, lng: -79.955451 },
    ...extra,
  });
  const enviar = (
    d: unknown,
    { sub = '100', imagen, ip, servidor = app, rol = 'CIUDADANO' }:
      { sub?: string; imagen?: Buffer; ip?: string; servidor?: INestApplication; rol?: string } = {},
  ) => {
    const r = request(servidor.getHttpServer())
      .post('/api/inspecciones/reportes')
      .set('Authorization', bearer(rol, sub))
      .field('datos', JSON.stringify(d));
    if (ip) r.set('X-Forwarded-For', ip);
    return imagen ? r.attach('foto', imagen, { filename: 'f.jpg', contentType: 'image/jpeg' }) : r;
  };
  const como = (metodo: 'get' | 'delete', ruta: string, sub = '100', rol = 'CIUDADANO') =>
    request(app.getHttpServer())[metodo](ruta).set('Authorization', bearer(rol, sub));
  const reportes = () => entorno.db.collection<any>('reportes_ciudadanos');
  const archivos = () => entorno.db.collection('fotos_reportes.files').countDocuments();
  const guardada = async (id: ObjectId) => {
    const trozos: Buffer[] = [];
    for await (const t of new GridFSBucket(entorno.db, { bucketName: 'fotos_reportes' }).openDownloadStream(id)) {
      trozos.push(t as Buffer);
    }
    return Buffer.concat(trozos);
  };

  it('guarda el reporte SIMULADO con la ubicación redondeada y solo el id del usuario', async () => {
    const d = datos();
    const res = await enviar(d).expect(201);
    expect(res.body).toMatchObject({
      id: d.id,
      tipo_criadero: 'LLANTA',
      ubicacion: { lat: -3.258, lng: -79.955 },
      tiene_foto: false,
      simulado: true,
    });
    const doc = await reportes().findOne({ _id: d.id });
    expect(doc.ubicacion).toEqual({ type: 'Point', coordinates: [-79.955, -3.258] });
    expect(doc.usuario_id).toBe('100');
    expect(JSON.stringify(doc)).not.toMatch(/test\.ec|258149|955451/);
  });

  it('no escribe la ubicación exacta en los logs, ni al guardar ni al rechazar', async () => {
    let escrito = '';
    const anotar = (t: unknown) => ((escrito += String(t)), true);
    const espias = [
      jest.spyOn(process.stdout, 'write').mockImplementation(anotar),
      jest.spyOn(process.stderr, 'write').mockImplementation(anotar),
    ];
    Logger.overrideLogger(new ConsoleLogger()); // el de las pruebas calla casi todo
    try {
      new Logger('Prueba').log('testigo');
      await enviar(datos(), { imagen: foto, sub: '150' }).expect(201);
      await enviar(datos({ tipo_criadero: 'PISCINA' }), { sub: '150' }).expect(400);
      await enviar(datos(), { imagen: Buffer.from('no es una imagen'), sub: '150' }).expect(415);
    } finally {
      espias.forEach((e) => e.mockRestore());
    }
    expect(escrito).toContain('testigo'); // la captura funciona
    expect(escrito).not.toMatch(/258149|955451/);
  });

  it('un reenvío no duplica y el id de otro usuario se rechaza', async () => {
    const d = datos();
    await enviar(d, { imagen: foto }).expect(201);
    const antes = await archivos();
    await enviar(d, { imagen: foto }).expect(200);
    await enviar(d, { sub: '101' }).expect(409);
    expect(await reportes().countDocuments({ _id: d.id })).toBe(1);
    expect(await archivos()).toBe(antes);
  });

  it('dos envíos simultáneos del mismo reporte dejan un documento y una foto', async () => {
    const antes = await archivos();
    const d = datos();
    const res = await Promise.all([enviar(d, { imagen: foto }), enviar(d, { imagen: foto })]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await archivos()).toBe(antes + 1);
  });

  it('guarda la foto re-codificada, sin EXIF ni GPS y ya orientada', async () => {
    const conGps = await sharp(foto)
      .withExif({ IFD0: { Make: 'CamaraDePrueba' }, IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '3/1 15/1 29/1' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const original = await sharp(conGps).metadata();
    expect(original.exif).toBeDefined();
    expect(conGps.includes('CamaraDePrueba')).toBe(true);

    const d = datos();
    await enviar(d, { imagen: conGps }).expect(201);
    const bytes = await guardada((await reportes().findOne({ _id: d.id })).foto);
    const meta = await sharp(bytes).metadata();
    expect([meta.exif, meta.xmp, meta.icc, meta.orientation]).toEqual([undefined, undefined, undefined, undefined]);
    expect(bytes.includes('CamaraDePrueba')).toBe(false);
    expect([meta.width, meta.height]).toEqual([20, 40]);
  });

  it('rechaza una foto grande (413) o que no es imagen (415) sin guardar nada', async () => {
    const [docs, fs] = [await reportes().countDocuments(), await archivos()];
    await enviar(datos(), { imagen: Buffer.concat([foto, Buffer.alloc(5 * 1024 * 1024)]) }).expect(413);
    await enviar(datos(), { imagen: Buffer.from('no soy una imagen') }).expect(415);
    await enviar(datos(), { imagen: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]) }).expect(415);
    expect([await reportes().countDocuments(), await archivos()]).toEqual([docs, fs]);
  });

  it('rechaza un tipo de criadero fuera de la lista, campos de más y coordenadas imposibles', async () => {
    await enviar(datos({ tipo_criadero: 'CASA_DE_UN_VECINO' })).expect(400);
    await enviar(datos({ nombre: 'Ana' })).expect(400);
    await enviar(datos({ ubicacion: { lat: -91, lng: 0 } })).expect(400);
    await enviar(datos({ ubicacion: undefined })).expect(400);
    await enviar('no es un objeto').expect(400);
  });

  it('cada quien lista y borra solo lo suyo, incluida la foto', async () => {
    const [a, b, ajeno] = [datos(), datos(), datos()];
    await enviar(a, { sub: '200', imagen: foto }).expect(201);
    await enviar(b, { sub: '200', imagen: foto }).expect(201);
    await enviar(ajeno, { sub: '201', imagen: foto }).expect(201);
    const fotoDe = async (id: string) => (await reportes().findOne({ _id: id })).foto as ObjectId;
    const existe = async (id: ObjectId) => !!(await entorno.db.collection('fotos_reportes.files').findOne({ _id: id }));
    const [fa, fb, fAjena] = [await fotoDe(a.id), await fotoDe(b.id), await fotoDe(ajeno.id)];

    const mios = await como('get', '/api/inspecciones/reportes/mios', '200').expect(200);
    expect(mios.body.map((r: { id: string }) => r.id)).toEqual([b.id, a.id]);
    expect(mios.body[0].usuario_id).toBeUndefined();

    await como('delete', `/api/inspecciones/reportes/${ajeno.id}`, '200').expect(404);
    await como('delete', '/api/inspecciones/reportes/no-es-un-id', '200').expect(404);
    await como('delete', `/api/inspecciones/reportes/${a.id}`, '200').expect(204);
    expect([await existe(fa), await existe(fb), await existe(fAjena)]).toEqual([false, true, true]);

    const borrados = await como('delete', '/api/inspecciones/reportes/mios', '200').expect(200);
    expect(borrados.body).toEqual({ borrados: 1 });
    expect([await existe(fb), await existe(fAjena)]).toEqual([false, true]);
    expect(await reportes().countDocuments({ usuario_id: '200' })).toBe(0);
    expect(await reportes().countDocuments({ usuario_id: '201' })).toBe(1);
  });

  const codigos = async (veces: number, opciones: () => Parameters<typeof enviar>[1]) => {
    const r: number[] = [];
    for (let i = 0; i < veces; i++) r.push((await enviar(datos(), { servidor: limitada, ...opciones() })).status);
    return r;
  };

  it('límite por usuario: 429 aunque cambie de IP, y un reenvío no cuenta', async () => {
    const d = datos();
    await enviar(d, { sub: '300', servidor: limitada, ip: '10.0.0.1' }).expect(201);
    await enviar(d, { sub: '300', servidor: limitada, ip: '10.0.0.1' }).expect(200);
    let n = 1;
    expect(await codigos(3, () => ({ sub: '300', ip: `10.0.0.${++n}` }))).toEqual([201, 201, 429]);
  });

  it('límite por IP entre usuarios distintos; lo rechazado no consume cupo', async () => {
    const ip = '10.1.0.1';
    expect(await codigos(4, () => ({ sub: '400', ip }))).toEqual([201, 201, 201, 429]);
    await enviar(datos(), { sub: '401', servidor: limitada, ip, imagen: Buffer.from('x') }).expect(415);
    expect(await codigos(3, () => ({ sub: '401', ip }))).toEqual([201, 201, 429]);
    // Manda la IP que añade el gateway (la última), no la que invente el cliente
    expect(await codigos(1, () => ({ sub: '402', ip: `1.2.3.4, ${ip}` }))).toEqual([429]);
    expect(await codigos(1, () => ({ sub: '402', ip: '10.1.0.2' }))).toEqual([201]);
  });

  it('las peticiones simultáneas no superan el límite', async () => {
    const res = await Promise.all(
      Array.from({ length: 10 }, () => enviar(datos(), { sub: '500', servidor: limitada, ip: '10.2.0.1' })),
    );
    expect(res.filter((r) => r.status === 201)).toHaveLength(3);
    expect(res.filter((r) => r.status === 429)).toHaveLength(7);
  });

  const ipsContadas = async (prefijo: string) =>
    (await entorno.redis.keys(`reportes:ip:${prefijo}*`)).map((k) => k.split(':')[2]);

  it('el cliente no puede falsificar su IP con su propio X-Forwarded-For', async () => {
    await enviar(datos(), { sub: '600', ip: '6.6.6.6, 10.9.0.1' }).expect(201);
    expect(await ipsContadas('6.6.6.6')).toEqual([]);
    expect(await ipsContadas('10.9.0.')).toEqual(['10.9.0.1']);
  });

  it('con 2 saltos (Caddy y gateway) cuenta la IP que vio Caddy, no la que invente el cliente', async () => {
    const produccion = await entorno.iniciar({ TRUST_PROXY_HOPS: '2' });
    // lo que llega: inventada por el cliente, cliente (la pone Caddy), Caddy (la pone el gateway)
    await enviar(datos(), { sub: '601', servidor: produccion, ip: '7.7.7.7, 10.9.1.1, 10.9.1.2' }).expect(201);
    expect(await ipsContadas('7.7.7.7')).toEqual([]);
    expect(await ipsContadas('10.9.1.')).toEqual(['10.9.1.1']);
  });

  it('TRUST_PROXY_HOPS vale 1 por defecto y solo admite enteros desde 0', () => {
    const con = (v?: string) =>
      cargarConfig({ JWT_SECRET, INSPECTION_MONGO_URI: 'mongodb://x', TRUST_PROXY_HOPS: v }).saltosProxy;
    expect([con(), con('0'), con('2')]).toEqual([1, 0, 2]);
    expect(() => con('-1')).toThrow('TRUST_PROXY_HOPS');
    expect(() => con('uno')).toThrow('TRUST_PROXY_HOPS');
  });

  it('por defecto: 10 por usuario y 30 por IP al día', () => {
    const config = cargarConfig({ JWT_SECRET, INSPECTION_MONGO_URI: 'mongodb://x' });
    expect(config.reportes).toEqual({ porUsuario: 10, porIp: 30 });
  });

  it('CIUDADANO no llega a inspecciones, trampas ni geolab', async () => {
    const rutas = [
      '/api/inspecciones',
      `/api/inspecciones/${randomUUID()}/fotos/${new ObjectId().toString()}`,
      '/api/trampas',
      '/api/trampas/zonas',
      '/api/trampas/cercanas?lat=-3.25&lng=-79.95',
      '/api/geolab/ovitrampas/cercanas',
      `/api/geolab/focos/x/viviendas`,
      '/api/geolab/intervencion',
      '/api/geolab/barrios/densidad',
      '/api/geolab/barrios/en-punto',
      '/api/geolab/geojson',
    ];
    for (const ruta of rutas) expect([ruta, (await como('get', ruta)).status]).toEqual([ruta, 403]);
    await como('get', `/api/inspecciones/${randomUUID()}`).expect(404); // esa ruta no existe
  });

  it.each(['TECNICO', 'SUPERVISOR', 'ADMIN'])('%s no puede usar las rutas de reportes', async (rol) => {
    await enviar(datos(), { rol }).expect(403);
    await como('get', '/api/inspecciones/reportes/mios', '7', rol).expect(403);
    await como('delete', '/api/inspecciones/reportes/mios', '7', rol).expect(403);
    await como('delete', `/api/inspecciones/reportes/${randomUUID()}`, '7', rol).expect(403);
  });

  it('sin token responde 401', async () => {
    await request(app.getHttpServer()).post('/api/inspecciones/reportes').expect(401);
    await request(app.getHttpServer()).get('/api/inspecciones/reportes/mios').expect(401);
  });
});
