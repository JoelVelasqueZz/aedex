import { StartedTestContainer } from 'testcontainers';
import { bearer, Falso, Gateway, levantarGateway, levantarRedis, puertoHost, servicioFalso } from './entorno';

jest.setTimeout(180_000);

let redis: StartedTestContainer;
let auth: Falso;
let conProxy: Gateway;
let sinProxy: Gateway;

const login = (gw: Gateway, xff: string) =>
  fetch(`${gw.url}/api/auth/login`, { method: 'POST', body: '{}', headers: { 'x-forwarded-for': xff } });

const estados = async (gw: Gateway, xffs: string[]) => {
  const r = [];
  for (const xff of xffs) r.push((await login(gw, xff)).status);
  return r;
};

beforeAll(async () => {
  const puerto = puertoHost();
  redis = await levantarRedis(puerto);
  auth = await servicioFalso('auth');
  const env = {
    REDIS_HOST: redis.getHost(),
    REDIS_PORT: String(puerto),
    AUTH_SERVICE_URL: auth.url,
    RATE_LIMIT_POR_MIN: '1000',
    RATE_LIMIT_LOGIN_POR_MIN: '2',
  };
  conProxy = await levantarGateway({ ...env, TRUST_PROXY_HOPS: '1' });
  sinProxy = await levantarGateway({ ...env, TRUST_PROXY_HOPS: '0' });
});

afterAll(async () => {
  delete process.env.TRUST_PROXY_HOPS;
  await conProxy?.cerrar();
  await sinProxy?.cerrar();
  await auth?.cerrar();
  await redis?.stop();
});

describe('IP real detrás del proxy', () => {
  it('con un salto, cada IP tiene su propio cupo', async () => {
    expect(await estados(conProxy, ['203.0.113.1', '203.0.113.1', '203.0.113.1'])).toEqual([200, 200, 429]);
    expect(await estados(conProxy, ['203.0.113.2'])).toEqual([200]);
  });

  it('con un salto, lo que el cliente anteponga a X-Forwarded-For no abre otro cupo', async () => {
    // El proxy de confianza escribe la IP real al final; lo anterior lo controla el cliente
    const xffs = ['198.51.100.1, 203.0.113.9', '198.51.100.2, 203.0.113.9', '198.51.100.3, 203.0.113.9'];
    expect(await estados(conProxy, xffs)).toEqual([200, 200, 429]);
  });

  it('sin proxys de confianza la cabecera se ignora', async () => {
    expect(await estados(sinProxy, ['203.0.113.50', '203.0.113.51', '203.0.113.52'])).toEqual([200, 200, 429]);
  });

  it.each(['-1', '1.5', 'si'])('no arranca con TRUST_PROXY_HOPS=%s', async (valor) => {
    await expect(levantarGateway({ TRUST_PROXY_HOPS: valor })).rejects.toThrow('TRUST_PROXY_HOPS');
  });
});
