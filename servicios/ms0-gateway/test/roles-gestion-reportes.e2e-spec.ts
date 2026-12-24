import { Logger } from '@nestjs/common';
import { StartedTestContainer } from 'testcontainers';
import { bearer, Falso, Gateway, levantarGateway, levantarRedis, puertoHost, servicioFalso } from './entorno';

jest.setTimeout(180_000);

/** Ver, anular y quitar la foto de un reporte propio: solo CIUDADANO, con la regla de /reportes. */
let inspection: Falso;
let redis: StartedTestContainer;
let gw: Gateway;

beforeAll(async () => {
  for (const metodo of ['log', 'warn', 'error'] as const) jest.spyOn(Logger.prototype, metodo).mockImplementation(() => undefined);
  const puerto = puertoHost();
  redis = await levantarRedis(puerto);
  inspection = await servicioFalso('inspection');
  gw = await levantarGateway({
    REDIS_HOST: redis.getHost(),
    REDIS_PORT: String(puerto),
    INSPECTION_SERVICE_URL: inspection.url,
    RATE_LIMIT_POR_MIN: '1000',
  });
});

afterAll(async () => {
  await gw?.cerrar();
  await inspection?.cerrar();
  await redis?.stop();
});

const RUTA = '/api/inspecciones/reportes/00000000-0000-4000-8000-000000000000';

describe.each([
  ['GET', RUTA],
  ['GET', `${RUTA}/foto`],
  ['POST', `${RUTA}/anular`],
  ['DELETE', `${RUTA}/foto`],
])('%s %s', (method, ruta) => {
  const pedir = (rol?: string) =>
    fetch(gw.url + ruta, { method, headers: { ...(rol && { authorization: bearer(rol) }) } });

  it('sin token responde 401 y no llega al servicio', async () => {
    const antes = inspection.recibidas.length;
    expect((await pedir()).status).toBe(401);
    expect(inspection.recibidas.length).toBe(antes);
  });

  it.each(['TECNICO', 'SUPERVISOR', 'ADMIN'])('%s recibe 403 y no llega al servicio', async (rol) => {
    const antes = inspection.recibidas.length;
    expect((await pedir(rol)).status).toBe(403);
    expect(inspection.recibidas.length).toBe(antes);
  });

  it('el del ciudadano llega al servicio con su método y ruta', async () => {
    expect((await pedir('CIUDADANO')).status).toBe(200);
    expect(inspection.recibidas.at(-1)).toMatchObject({ method, url: ruta });
  });
});
