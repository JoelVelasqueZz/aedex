import { Logger } from '@nestjs/common';
import { StartedTestContainer } from 'testcontainers';
import { bearer, Falso, Gateway, levantarGateway, levantarRedis, puertoHost, servicioFalso } from './entorno';

jest.setTimeout(180_000);

let inspection: Falso;
let redis: StartedTestContainer;
let gw: Gateway;

beforeAll(async () => {
  for (const metodo of ['log', 'warn', 'error'] as const) jest.spyOn(Logger.prototype, metodo).mockImplementation(() => undefined);
  const puerto = puertoHost();
  redis = await levantarRedis(puerto);
  inspection = await servicioFalso('inspection');
  gw = await levantarGateway({ REDIS_HOST: redis.getHost(), REDIS_PORT: String(puerto), INSPECTION_SERVICE_URL: inspection.url, RATE_LIMIT_POR_MIN: '1000' });
});
afterAll(async () => {
  await gw?.cerrar();
  await inspection?.cerrar();
  await redis?.stop();
});

const RUTAS = ['/api/parroquias', '/api/parroquias/geojson', '/api/parroquias/resumen?desde=2026-12-06'];
const pedir = (ruta: string, rol?: string, method = 'GET') =>
  fetch(gw.url + ruta, { method, headers: rol ? { authorization: bearer(rol) } : {} });

describe('/api/parroquias', () => {
  it('sin token 401, la ciudadanía 403, y no llega al servicio', async () => {
    for (const ruta of RUTAS) {
      expect((await pedir(ruta)).status).toBe(401);
      expect((await pedir(ruta, 'CIUDADANO')).status).toBe(403);
    }
    expect(inspection.recibidas).toHaveLength(0);
  });

  it.each(['TECNICO', 'SUPERVISOR', 'ADMIN'])('%s llega al servicio, solo para leer', async (rol) => {
    for (const ruta of RUTAS) {
      expect((await pedir(ruta, rol)).status).toBe(200);
      expect(inspection.recibidas.at(-1)).toMatchObject({ method: 'GET', url: ruta });
    }
    expect((await pedir('/api/parroquias', rol, 'POST')).status).toBe(403);
  });
});
