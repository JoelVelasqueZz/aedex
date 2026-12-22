import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import Redis from 'ioredis';
import { StartedTestContainer } from 'testcontainers';
import { bearer, Falso, Gateway, JWT_SECRET, levantarGateway, levantarRedis, puertoHost, servicioFalso } from './entorno';

jest.setTimeout(180_000);

const jwt = new JwtService({ secret: JWT_SECRET });
const falsos: Record<string, Falso> = {};
let redis: StartedTestContainer;
let cliente: Redis;
let gw: Gateway;
let avisos: jest.SpyInstance;

beforeAll(async () => {
  for (const metodo of ['log', 'error'] as const) jest.spyOn(Logger.prototype, metodo).mockImplementation(() => undefined);
  avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  const puerto = puertoHost();
  redis = await levantarRedis(puerto);
  cliente = new Redis(puerto, redis.getHost());
  cliente.on('error', () => undefined);
  for (const n of ['auth', 'tag']) falsos[n] = await servicioFalso(n);
  gw = await levantarGateway({
    REDIS_HOST: redis.getHost(),
    REDIS_PORT: String(puerto),
    AUTH_SERVICE_URL: falsos.auth.url,
    TAG_SERVICE_URL: falsos.tag.url,
    RATE_LIMIT_POR_MIN: '1000',
  });
});

afterAll(async () => {
  await gw?.cerrar();
  cliente?.disconnect();
  await Promise.all(Object.values(falsos).map((f) => f.cerrar()));
  await redis?.stop();
});

const pedir = (authorization: string, ruta = '/api/zonas', method = 'GET') => fetch(gw.url + ruta, { method, headers: { authorization } });

describe('corte de sesiones', () => {
  const segundo = Math.floor(Date.now() / 1000);
  const corte = segundo * 1000 + 500;
  const token = (claims: object) => `Bearer ${jwt.sign({ sub: '40', rol: 'SUPERVISOR', iat: segundo, ...claims }, { expiresIn: '1h' })}`;

  beforeAll(() => cliente.set('auth:corte:40', corte));

  it.each([
    ['anterior, del mismo segundo', { emitido_ms: corte - 1 }],
    ['del mismo milisegundo', { emitido_ms: corte }],
    ['sin emitido_ms, anterior por iat', {}],
  ])('token %s: 401 con su código y sin llegar al servicio', async (_, claims) => {
    const antes = falsos.tag.recibidas.length;
    const r = await pedir(token(claims));
    expect(r.status).toBe(401);
    expect(await r.json()).toMatchObject({ statusCode: 401, codigo: 'CUENTA_CAMBIADA', error: 'Tu cuenta cambió. Entra de nuevo' });
    expect(falsos.tag.recibidas).toHaveLength(antes);
  });

  it.each([
    ['posterior, del mismo segundo', { emitido_ms: corte + 1 }],
    ['sin emitido_ms, posterior por iat', { iat: segundo + 1 }],
    ['de otra persona', { sub: '4', emitido_ms: corte - 1 }],
    ['sin sub', { sub: undefined, emitido_ms: corte - 1 }],
  ])('token %s: pasa', async (_, claims) => {
    expect((await pedir(token(claims))).status).toBe(200);
  });

  it('manda sobre el 403 por rol: la persona tiene que volver a entrar', async () => {
    expect((await pedir(token({ emitido_ms: corte - 1 }), '/api/auth/users')).status).toBe(401);
  });

  it('los demás 401 no llevan código', async () => {
    const r = await pedir('Bearer basura');
    expect(r.status).toBe(401);
    expect(await r.json()).not.toHaveProperty('codigo');
  });

  it('entrar no mira el corte', async () => {
    expect((await pedir(token({ emitido_ms: corte - 1 }), '/api/auth/login', 'POST')).status).toBe(200);
  });
});

describe('rutas de usuarios', () => {
  it.each([
    ['GET', '/api/auth/users', ['ADMIN']],
    ['POST', '/api/auth/users', ['ADMIN']],
    ['PATCH', '/api/auth/users/4', ['ADMIN']],
    ['GET', '/api/auth/users/nombres?ids=1', ['ADMIN', 'SUPERVISOR']],
    ['POST', '/api/auth/users/nombres', []],
    ['GET', '/api/auth/me', ['ADMIN', 'SUPERVISOR', 'TECNICO', 'CIUDADANO']],
  ])('%s %s: solo %j', async (method, ruta, permitidos: string[]) => {
    for (const rol of ['ADMIN', 'SUPERVISOR', 'TECNICO', 'CIUDADANO']) {
      expect([rol, (await pedir(bearer(rol), ruta, method)).status]).toEqual([rol, permitidos.includes(rol) ? 200 : 403]);
    }
  });
});

// Al final: deja el archivo sin Redis
describe('sin Redis', () => {
  it('deja pasar y lo avisa una sola vez', async () => {
    await redis.stop();
    avisos.mockClear();
    for (let i = 0; i < 4; i++) expect((await pedir(bearer())).status).toBe(200);
    expect(avisos.mock.calls.filter(([m]) => /corte de sesiones/.test(m))).toHaveLength(1);
  });
});
