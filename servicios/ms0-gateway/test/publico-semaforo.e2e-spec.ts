import { Logger } from '@nestjs/common';
import { StartedTestContainer } from 'testcontainers';
import { bearer, Falso, Gateway, levantarGateway, levantarRedis, puertoHost, servicioFalso } from './entorno';

jest.setTimeout(180_000);

const RUTA = '/api/publico/semaforo';

describe('/api/publico/semaforo: el nivel de la provincia, sin token', () => {
  let redis: StartedTestContainer;
  let ml: Falso;
  let datos: Falso;
  let gw: Gateway;
  const pedir = (ruta: string, method = 'GET', rol?: string) =>
    fetch(gw.url + ruta, { method, headers: rol ? { authorization: bearer(rol) } : {} });

  beforeAll(async () => {
    for (const metodo of ['log', 'warn', 'error'] as const) jest.spyOn(Logger.prototype, metodo).mockImplementation(() => undefined);
    const puerto = puertoHost();
    redis = await levantarRedis(puerto);
    [ml, datos] = await Promise.all([servicioFalso('ml'), servicioFalso('datos')]);
    gw = await levantarGateway({
      REDIS_HOST: redis.getHost(), REDIS_PORT: String(puerto), RATE_LIMIT_POR_MIN: '1000', RATE_LIMIT_PUBLICO_POR_MIN: '10',
      ML_SERVICE_URL: ml.url, DATOS_SERVICE_URL: datos.url,
    });
  });
  beforeEach(() => redis.exec(['redis-cli', 'flushall']));
  afterAll(async () => {
    delete process.env.RATE_LIMIT_PUBLICO_POR_MIN;
    await gw?.cerrar();
    await Promise.all([ml?.cerrar(), datos?.cerrar()]);
    await redis?.stop();
  });

  it('GET y HEAD llegan a ml-service sin token', async () => {
    expect((await pedir(RUTA)).status).toBe(200);
    expect((await pedir(RUTA, 'HEAD')).status).toBe(200);
    expect([...new Set(ml.recibidas.map((r) => r.url))]).toEqual([RUTA]);
  });

  it('es de solo lectura y exacta, y no abre el resto del pronóstico', async () => {
    const antes = ml.recibidas.length;
    for (const metodo of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect([metodo, (await pedir(RUTA, metodo)).status]).toEqual([metodo, 401]);
      expect([metodo, (await pedir(RUTA, metodo, 'ADMIN')).status]).toEqual([metodo, 403]);
    }
    expect((await pedir(`${RUTA}/`)).status).toBe(404);
    for (const ruta of ['/api/ml/semaforo', '/api/ml/pronostico', '/api/ml/riesgo']) {
      expect([ruta, (await pedir(ruta)).status]).toEqual([ruta, 401]);
    }
    expect(ml.recibidas.length).toBe(antes);
  });

  it('comparte el límite con las otras rutas públicas', async () => {
    const estados = [];
    for (let i = 0; i < 11; i++) estados.push((await pedir(i % 2 ? '/api/publico/tendencia' : RUTA)).status);
    expect(estados).toEqual([...Array(10).fill(200), 429]);
  });
});
