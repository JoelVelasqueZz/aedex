import { Logger } from '@nestjs/common';
import { StartedTestContainer } from 'testcontainers';
import { bearer, Falso, Gateway, levantarGateway, levantarRedis, puertoHost, servicioFalso } from './entorno';

jest.setTimeout(180_000);

/** Las rutas de ovitrampas usan la regla que ya había para /api/objetos: el rol lo decide tag-service. */
describe('rutas de lotes, instalación y reubicación', () => {
  let tag: Falso;
  let redis: StartedTestContainer;
  let gw: Gateway;
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

  beforeAll(async () => {
    for (const metodo of ['log', 'warn', 'error'] as const) jest.spyOn(Logger.prototype, metodo).mockImplementation(() => undefined);
    const puerto = puertoHost();
    redis = await levantarRedis(puerto);
    tag = await servicioFalso('tag');
    gw = await levantarGateway({
      REDIS_HOST: redis.getHost(), REDIS_PORT: String(puerto), TAG_SERVICE_URL: tag.url, RATE_LIMIT_POR_MIN: '1000',
    });
  });
  afterAll(async () => {
    await gw?.cerrar();
    await tag?.cerrar();
    await redis?.stop();
  });

  it.each([
    ['POST', '/api/objetos/lotes'],
    ['GET', '/api/objetos/lotes'],
    ['GET', `/api/objetos/lotes/${ID}/qr.pdf`],
    ['GET', `/api/objetos/${ID}/qr.pdf`],
    ['POST', `/api/objetos/${ID}/instalacion`],
    ['POST', `/api/objetos/${ID}/reubicacion`],
    ['GET', `/api/objetos/${ID}/movimientos`],
  ])('%s %s llega a tag-service con el token, y sin token no pasa', async (method, ruta) => {
    const pedir = (headers: Record<string, string>) =>
      fetch(gw.url + ruta, { method, headers: { 'content-type': 'application/json', ...headers }, body: method === 'POST' ? '{"a":1}' : undefined });

    const antes = tag.recibidas.length;
    expect((await pedir({})).status).toBe(401);
    expect(tag.recibidas.length).toBe(antes);

    const authorization = bearer('TECNICO');
    expect((await pedir({ authorization })).status).toBe(200);
    expect(tag.recibidas.at(-1)).toMatchObject({ method, url: ruta, bytes: method === 'POST' ? 7 : 0, headers: { authorization } });
  });
});
