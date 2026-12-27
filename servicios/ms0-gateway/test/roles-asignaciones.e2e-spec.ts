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

const LEER = ['/api/asignaciones', '/api/asignaciones/mias'];
const pedir = (ruta: string, rol?: string, method = 'GET') =>
  fetch(gw.url + ruta, { method, headers: rol ? { authorization: bearer(rol) } : {} });

describe('/api/asignaciones', () => {
  it('sin token 401, la ciudadanía 403, y no llega al servicio', async () => {
    for (const ruta of LEER) {
      expect((await pedir(ruta)).status).toBe(401);
      expect((await pedir(ruta, 'CIUDADANO')).status).toBe(403);
    }
    expect((await pedir('/api/asignaciones/7', 'CIUDADANO', 'PUT')).status).toBe(403);
    expect(inspection.recibidas).toHaveLength(0);
  });

  it('un técnico lee pero no asigna', async () => {
    expect((await pedir('/api/asignaciones/mias', 'TECNICO')).status).toBe(200);
    expect(inspection.recibidas.at(-1)).toMatchObject({ method: 'GET', url: '/api/asignaciones/mias' });
    const antes = inspection.recibidas.length;
    expect((await pedir('/api/asignaciones/7', 'TECNICO', 'PUT')).status).toBe(403);
    expect(inspection.recibidas).toHaveLength(antes);
  });

  it.each(['SUPERVISOR', 'ADMIN'])('%s lee y asigna', async (rol) => {
    expect((await pedir('/api/asignaciones', rol)).status).toBe(200);
    expect((await pedir('/api/asignaciones/7', rol, 'PUT')).status).toBe(200);
    expect(inspection.recibidas.at(-1)).toMatchObject({ method: 'PUT', url: '/api/asignaciones/7' });
  });
});
