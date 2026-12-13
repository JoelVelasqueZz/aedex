import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import Redis from 'ioredis';
import request from 'supertest';
import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { AppModule, configurarApp } from '../src/app.module';

jest.setTimeout(240_000);

const JWT_SECRET = 'clave-jwt-de-prueba-de-al-menos-32-bytes';
const ZONA = {
  id: 'z-centro',
  nombre: 'Centro',
  parroquia: 'Machala',
  geom: { type: 'Polygon', coordinates: [[[-79.97, -3.27], [-79.94, -3.27], [-79.94, -3.24], [-79.97, -3.24], [-79.97, -3.27]]] },
};
const DENTRO = { type: 'Point', coordinates: [-79.9554, -3.2581] };

describe('tag-service (e2e)', () => {
  let pg: StartedPostgreSqlContainer;
  let redisC: StartedTestContainer;
  let redis: Redis;
  let app: INestApplication;
  const jwt = new JwtService({ secret: JWT_SECRET });
  const bearer = (rol: string) => `Bearer ${jwt.sign({ sub: '1', email: 'x@test.ec', rol })}`;
  const http = () => request(app.getHttpServer());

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
      TAG_BASE_URL: 'https://vt.ec/t',
    });
    redis = new Redis({ host: redisC.getHost(), port: redisC.getMappedPort(6379) });

    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await Promise.all([pg?.stop(), redisC?.stop()]);
  });

  it('flujo completo: zona, ovitrampa, etiqueta, verificación y eventos', async () => {
    await http().get('/health').expect(200);
    await http().post('/api/zonas').send(ZONA).expect(401);
    await http().post('/api/zonas').set('Authorization', bearer('TECNICO')).send(ZONA).expect(403);

    const zona = await http().post('/api/zonas').set('Authorization', bearer('ADMIN')).send(ZONA).expect(201);
    expect(zona.body.geom.type).toBe('Polygon');
    await http().post('/api/zonas').set('Authorization', bearer('ADMIN')).send(ZONA).expect(409);
    const corbata = { ...ZONA, id: 'z-mala', geom: { type: 'Polygon', coordinates: [[[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]]] } };
    await http().post('/api/zonas').set('Authorization', bearer('ADMIN')).send(corbata).expect(400);

    const nuevo = { tipo: 'OVITRAMPA', nombre: 'OV-01', ubicacion: DENTRO };
    const objeto = await http().post('/api/objetos').set('Authorization', bearer('SUPERVISOR')).send(nuevo).expect(201);
    expect(objeto.body).toMatchObject({ zona_id: 'z-centro', estado: 'ACTIVO', tipo: 'OVITRAMPA' });
    await http()
      .post('/api/objetos')
      .set('Authorization', bearer('ADMIN'))
      .send({ ...nuevo, ubicacion: { type: 'Point', coordinates: [-79.0, -2.0] } })
      .expect(400);

    const lista = await http().get('/api/objetos?zona_id=z-centro').set('Authorization', bearer('TECNICO')).expect(200);
    expect(lista.body).toHaveLength(1);

    const tag = await http()
      .post(`/api/objetos/${objeto.body.id}/etiquetas`)
      .set('Authorization', bearer('ADMIN'))
      .send({ canal: 'NFC' })
      .expect(201);
    expect(tag.body.url).toBe(`https://vt.ec/t/${objeto.body.id}?s=${tag.body.firma}`);
    expect(tag.body.url.length).toBeLessThanOrEqual(100);
    expect(Buffer.from(tag.body.qr_png_base64, 'base64').subarray(1, 4).toString()).toBe('PNG');

    const png = await http().get(`/api/etiquetas/${tag.body.etiqueta_id}/qr.png`).set('Authorization', bearer('TECNICO')).expect(200);
    expect(png.headers['content-type']).toBe('image/png');

    const verificar = (firma: string) =>
      http().post('/api/etiquetas/verificar').set('Authorization', bearer('TECNICO')).send({ objeto_id: objeto.body.id, firma }).expect(200);
    expect((await verificar(tag.body.firma)).body).toMatchObject({ valida: true, objeto: { id: objeto.body.id } });
    expect((await verificar('firma-falsa')).body.valida).toBe(false);

    const eventos = await redis.xrange('eventos:tags', '-', '+');
    expect(eventos).toHaveLength(1);
    const campos = Object.fromEntries(eventos[0][1].reduce<string[][]>((p, v, i, a) => (i % 2 ? p : [...p, [v, a[i + 1]]]), []));
    expect(campos).toMatchObject({ evento: 'tag.registered', objeto_id: objeto.body.id, zona_id: 'z-centro', tipo: 'OVITRAMPA', estado: 'ACTIVO', nombre: 'OV-01' });
    expect(JSON.parse(campos.ubicacion)).toEqual(DENTRO);
    expect(await redis.xlen('eventos:zonas')).toBe(1);

    await http().patch(`/api/objetos/${objeto.body.id}`).set('Authorization', bearer('ADMIN')).send({ estado: 'RETIRADO' }).expect(200);
    expect((await verificar(tag.body.firma)).body.valida).toBe(false);
    await http().patch(`/api/objetos/${objeto.body.id}`).set('Authorization', bearer('ADMIN')).send({ estado: 'ACTIVO' }).expect(409);
    expect(await redis.xlen('eventos:tags')).toBe(2);
  });
});
