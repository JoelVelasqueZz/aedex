import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import Redis from 'ioredis';
import request from 'supertest';
import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { DataSource } from 'typeorm';
import { AppModule, configurarApp } from '../src/app.module';
import { CATALOGO, LOTE } from '../src/demo/catalogo';
import { borrarDemo, estadoDemo, sembrarDemo } from '../src/demo/siembra';
import { FirmaService } from '../src/etiquetas/firma.service';
import { EventosService } from '../src/eventos/eventos.service';

jest.setTimeout(240_000);

const JWT_SECRET = 'clave-jwt-de-prueba-de-al-menos-32-bytes';
const TOTAL_ZONAS = CATALOGO.length;
const TOTAL_TRAMPAS = CATALOGO.reduce((n, z) => n + z.puntos.length, 0);

describe('datos de demostración (e2e)', () => {
  let pg: StartedPostgreSqlContainer;
  let redisC: StartedTestContainer;
  let redis: Redis;
  let app: INestApplication;
  let ds: DataSource;
  let firma: FirmaService;
  let eventos: EventosService;
  const jwt = new JwtService({ secret: JWT_SECRET });
  const admin = `Bearer ${jwt.sign({ sub: '1', email: 'x@test.ec', rol: 'ADMIN' })}`;
  const http = () => request(app.getHttpServer());
  const sembrar = () => sembrarDemo(ds, firma, eventos);
  const contar = async (tabla: string, filtro = 'true') =>
    Number((await ds.query(`SELECT count(*) AS n FROM ${tabla} WHERE ${filtro}`))[0].n);
  const entradas = async (stream: string) =>
    (await redis.xrange(stream, '-', '+')).map(([, c]) => {
      const o: Record<string, string> = {};
      for (let i = 0; i < c.length; i += 2) o[c[i]] = c[i + 1];
      return o;
    });

  beforeAll(async () => {
    [pg, redisC] = await Promise.all([
      new PostgreSqlContainer('postgis/postgis:16-3.4').start(),
      new GenericContainer('redis:7-alpine').withExposedPorts(6379).start(),
    ]);
    Object.assign(process.env, {
      DB_HOST: pg.getHost(),
      DB_PORT: String(pg.getPort()),
      TAG_DB_NAME: pg.getDatabase(),
      TAG_DB_USER: pg.getUsername(),
      TAG_DB_PASSWORD: pg.getPassword(),
      REDIS_HOST: redisC.getHost(),
      REDIS_PORT: String(redisC.getMappedPort(6379)),
      REDIS_PASSWORD: '',
      JWT_SECRET,
      TAG_HMAC_SECRET: 'clave-hmac-de-prueba-de-al-menos-32-bytes',
      TAG_BASE_URL: 'https://vt.ec',
    });
    redis = new Redis({ host: redisC.getHost(), port: redisC.getMappedPort(6379) });
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    ds = app.get<DataSource>(getDataSourceToken());
    firma = app.get(FirmaService);
    eventos = app.get(EventosService);
  });

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await Promise.all([pg?.stop(), redisC?.stop()]);
  });

  it('siembra zonas, ovitrampas y una etiqueta QR firmada por trampa, todo con su lote', async () => {
    const m = await sembrar();

    expect(m.lote).toBe(LOTE);
    expect([m.zonas.length, m.trampas.length]).toEqual([TOTAL_ZONAS, TOTAL_TRAMPAS]);
    expect(await contar('zona', `lote = '${LOTE}'`)).toBe(TOTAL_ZONAS);
    expect(await contar('objeto_campo', `lote = '${LOTE}' AND estado = 'ACTIVO'`)).toBe(TOTAL_TRAMPAS);
    expect(await contar('etiqueta', 'activa')).toBe(TOTAL_TRAMPAS);
    for (const t of m.trampas) expect(firma.verificar(t.objeto_id, t.firma)).toBe(true);
  });

  it('PostGIS confirma que las zonas no se tocan y que cada trampa está en la suya', async () => {
    const [{ n }] = await ds.query('SELECT count(*) AS n FROM zona a JOIN zona b ON a.id < b.id AND ST_Intersects(a.geom, b.geom)');
    expect(Number(n)).toBe(0);
    expect(await contar('objeto_campo o JOIN zona z ON z.id = o.zona_id', 'NOT ST_Covers(z.geom, o.ubicacion)')).toBe(0);
  });

  it('los eventos llevan el lote', async () => {
    expect((await entradas('eventos:zonas')).every((e) => e.lote === LOTE)).toBe(true);
    const tags = await entradas('eventos:tags');
    expect(tags).toHaveLength(TOTAL_TRAMPAS);
    expect(tags.every((e) => e.lote === LOTE && e.evento === 'tag.registered')).toBe(true);
  });

  it('la API no expone el lote', async () => {
    const zonas = await http().get('/api/zonas').set('Authorization', admin).expect(200);
    const objetos = await http().get('/api/objetos').set('Authorization', admin).expect(200);
    expect(zonas.body[0]).not.toHaveProperty('lote');
    expect(objetos.body[0]).not.toHaveProperty('lote');
  });

  it('repetir la siembra no duplica nada y conserva ids y firmas', async () => {
    const primera = await sembrar();
    const segunda = await sembrar();
    expect(segunda.trampas.map((t) => [t.objeto_id, t.firma])).toEqual(primera.trampas.map((t) => [t.objeto_id, t.firma]));
    expect(await contar('zona')).toBe(TOTAL_ZONAS);
    expect(await contar('objeto_campo')).toBe(TOTAL_TRAMPAS);
    expect(await contar('etiqueta')).toBe(TOTAL_TRAMPAS);
  });

  it('quita del lote lo que ya no está en el catálogo', async () => {
    const [primera, ...resto] = CATALOGO;
    await sembrarDemo(ds, firma, eventos, [{ ...primera, puntos: primera.puntos.slice(1) }, ...resto]);
    expect(await contar('objeto_campo')).toBe(TOTAL_TRAMPAS - 1);
    expect(await contar('etiqueta')).toBe(TOTAL_TRAMPAS - 1);
    await sembrar();
    expect(await contar('objeto_campo')).toBe(TOTAL_TRAMPAS);
  });

  it('con las instalaciones escribe quién la colocó y cuándo, sin repetir ni cambiar los QR', async () => {
    const firmas = async () => (await ds.query('SELECT objeto_id, firma FROM etiqueta WHERE activa ORDER BY objeto_id')) as unknown[];
    const { trampas } = await sembrar();
    const antes = await firmas();
    const instalaciones = trampas.map((t, i) => ({
      objeto_id: t.objeto_id, usuario_id: 20 + (i % 8), en: new Date(Date.UTC(2026, 8, 1, 14, i % 60)).toISOString(), precision: 6,
    }));
    await expect(sembrarDemo(ds, firma, eventos, CATALOGO, instalaciones.slice(1))).rejects.toThrow('Falta la instalación de 1');
    for (let vez = 0; vez < 2; vez++) {
      const m = await sembrarDemo(ds, firma, eventos, CATALOGO, instalaciones);
      expect(m.trampas.every((t, i) => t.instalada_en === instalaciones[i].en)).toBe(true);
      expect(await contar('movimiento_objeto', "tipo = 'INSTALACION'")).toBe(TOTAL_TRAMPAS);
    }
    const filas = await ds.query('SELECT o.instalado_en, o.creado_en, m.capturado_en, m.usuario_id FROM objeto_campo o JOIN movimiento_objeto m ON m.objeto_id = o.id');
    expect(filas.every((f: any) => +f.instalado_en === +f.capturado_en && f.creado_en <= f.instalado_en && Number(f.usuario_id) >= 20)).toBe(true);
    expect(await firmas()).toEqual(antes);
    expect((await entradas('eventos:tags')).at(-1)).toMatchObject({ evento: 'tag.registered', instalada_en: instalaciones.at(-1)!.en });
  });

  it('el borrado solo alcanza el lote y avisa de las zonas que conserva', async () => {
    const cuadrado = [[-79.5, -3.2], [-79.49, -3.2], [-79.49, -3.19], [-79.5, -3.19], [-79.5, -3.2]];
    await http().post('/api/zonas').set('Authorization', admin)
      .send({ id: 'z-propia', nombre: 'Propia', parroquia: 'Machala', geom: { type: 'Polygon', coordinates: [cuadrado] } })
      .expect(201);
    await http().post('/api/objetos').set('Authorization', admin)
      .send({ tipo: 'OVITRAMPA', nombre: 'MIA', zona_id: 'z-propia', ubicacion: { type: 'Point', coordinates: [-79.495, -3.195] } })
      .expect(201);
    const [lng, lat] = CATALOGO[0].puntos[0].coordenadas;
    await http().post('/api/objetos').set('Authorization', admin)
      .send({ tipo: 'OVITRAMPA', nombre: 'A-MANO', zona_id: CATALOGO[0].id, ubicacion: { type: 'Point', coordinates: [lng, lat] } })
      .expect(201);
    expect((await estadoDemo(ds)).ajenasEnZonasDelLote).toBe(1);

    const r = await borrarDemo(ds, eventos);

    expect(r).toEqual({ zonas: TOTAL_ZONAS - 1, objetos: TOTAL_TRAMPAS, etiquetas: TOTAL_TRAMPAS, conservadas: [CATALOGO[0].id] });
    expect(await contar('zona', `id = 'z-propia'`)).toBe(1);
    expect(await contar('objeto_campo', `nombre IN ('MIA', 'A-MANO')`)).toBe(2);
    expect(await contar('objeto_campo', `lote IS NOT NULL`)).toBe(0);
    expect((await entradas('eventos:zonas')).at(-1)).toMatchObject({ evento: 'demo.borrado', lote: LOTE });
  });
});
