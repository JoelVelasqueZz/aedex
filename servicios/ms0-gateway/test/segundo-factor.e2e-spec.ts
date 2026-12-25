import { StartedTestContainer } from 'testcontainers';
import { bearer, Falso, Gateway, levantarGateway, levantarRedis, puertoHost, servicioFalso } from './entorno';

jest.setTimeout(180_000);

/** Las rutas del ingreso a medias van sin token (llevan su propio ticket) y con el límite del inicio de sesión. */
const CON_TICKET = ['/api/auth/segundo-factor', '/api/auth/segundo-factor/alta', '/api/auth/segundo-factor/alta/confirmar'];

const falsos: Record<string, Falso> = {};
let redis: StartedTestContainer;
let gw: Gateway;

beforeAll(async () => {
  const puerto = puertoHost();
  redis = await levantarRedis(puerto);
  for (const n of ['auth', 'tag', 'inspection', 'notification', 'datos', 'ml', 'epi']) falsos[n] = await servicioFalso(n);
  gw = await levantarGateway({
    REDIS_HOST: redis.getHost(),
    REDIS_PORT: String(puerto),
    AUTH_SERVICE_URL: falsos.auth.url,
    TAG_SERVICE_URL: falsos.tag.url,
    INSPECTION_SERVICE_URL: falsos.inspection.url,
    NOTIFICATION_SERVICE_URL: falsos.notification.url,
    DATOS_SERVICE_URL: falsos.datos.url,
    ML_SERVICE_URL: falsos.ml.url,
    EPI_SERVICE_URL: falsos.epi.url,
    RATE_LIMIT_POR_MIN: '1000',
    RATE_LIMIT_LOGIN_POR_MIN: '8',
  });
});

afterAll(async () => {
  await gw?.cerrar();
  await Promise.all(Object.values(falsos).map((f) => f.cerrar()));
  await redis?.stop();
});

const pedir = (ruta: string, method = 'POST', headers: Record<string, string> = {}) =>
  fetch(gw.url + ruta, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(method === 'POST' && { body: '{}' }),
  });

describe('segundo factor', () => {
  it('lo que hace una sesión con su segundo factor pide token, y restablecer, ser ADMIN', async () => {
    expect((await pedir('/api/auth/me/segundo-factor', 'GET')).status).toBe(401);
    expect((await pedir('/api/auth/me/segundo-factor/alta')).status).toBe(401);
    const conSesion = { authorization: bearer('SUPERVISOR') };
    expect((await pedir('/api/auth/me/segundo-factor/alta', 'POST', conSesion)).status).toBe(200);
    expect((await pedir('/api/auth/users/3/segundo-factor', 'DELETE', conSesion)).status).toBe(403);
    expect((await pedir('/api/auth/users/3/segundo-factor', 'DELETE', { authorization: bearer('ADMIN') })).status).toBe(200);
  });

  it('las tres rutas del ticket no piden token, solo por POST y solo esas', async () => {
    for (const ruta of CON_TICKET) {
      const r = await pedir(ruta);
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ servicio: 'auth', url: ruta });
      expect((await pedir(ruta, 'GET')).status).toBe(401);
    }
    expect((await pedir('/api/auth/segundo-factor/otra')).status).toBe(401);
    expect((await pedir('/api/auth/segundo-factor/alta/confirmar/mas')).status).toBe(401);
  });

  it('cuentan en el límite del inicio de sesión', async () => {
    // Quedan los intentos que no gastó la prueba anterior (8 por minuto, ya van 3)
    const estados: number[] = [];
    for (let i = 0; i < 8; i++) estados.push((await pedir(CON_TICKET[i % 3])).status);
    expect(estados.at(-1)).toBe(429);
    expect((await pedir('/api/auth/login')).status).toBe(429);
    expect((await pedir('/api/auth/google/inicio')).status).toBe(200);
  });
});
