import { Logger } from '@nestjs/common';
import { StartedTestContainer } from 'testcontainers';
import { bearer, Falso, Gateway, levantarGateway, levantarRedis, puertoHost, servicioFalso } from './entorno';

jest.setTimeout(180_000);

const falsos: Record<string, Falso> = {};
let redis: StartedTestContainer;
let gw: Gateway;

beforeAll(async () => {
  for (const metodo of ['log', 'warn', 'error'] as const) jest.spyOn(Logger.prototype, metodo).mockImplementation(() => undefined);
  const puerto = puertoHost();
  redis = await levantarRedis(puerto);
  for (const n of ['inspection', 'epi']) falsos[n] = await servicioFalso(n);
  gw = await levantarGateway({
    REDIS_HOST: redis.getHost(),
    REDIS_PORT: String(puerto),
    INSPECTION_SERVICE_URL: falsos.inspection.url,
    EPI_SERVICE_URL: falsos.epi.url,
    RATE_LIMIT_POR_MIN: '1000',
  });
});

afterAll(async () => {
  await gw?.cerrar();
  await Promise.all(Object.values(falsos).map((f) => f.cerrar()));
  await redis?.stop();
});

const ROLES = ['ADMIN', 'SUPERVISOR', 'TECNICO', 'CIUDADANO'];
const pedir = (ruta: string, method: string, rol?: string) =>
  fetch(gw.url + ruta, { method, headers: rol ? { authorization: bearer(rol) } : {} });

describe.each([
  ['GET', '/api/epi/ranking?semana=2026-50', ['ADMIN', 'SUPERVISOR']],
  ['POST', '/api/epi/ranking/reconstruir', ['ADMIN']],
  ['GET', '/api/trampas/cobertura', ['ADMIN', 'SUPERVISOR', 'TECNICO']],
  ['POST', '/api/trampas/cobertura/reconstruir', ['ADMIN']],
  ['GET', '/api/inspecciones/participacion?semana=2026-50', ['ADMIN', 'SUPERVISOR']],
  ['POST', '/api/inspecciones/participacion/reconstruir', ['ADMIN']],
])('%s %s', (method, ruta, permitidos) => {
  const llamadas = () => falsos.epi.recibidas.length + falsos.inspection.recibidas.length;

  it('sin token responde 401 y no llega al servicio', async () => {
    const antes = llamadas();
    expect((await pedir(ruta, method)).status).toBe(401);
    expect(llamadas()).toBe(antes);
  });

  it(`solo pasan ${permitidos.join(', ')}; el resto recibe 403`, async () => {
    for (const rol of ROLES) {
      const antes = llamadas();
      const r = await pedir(ruta, method, rol);
      expect([rol, r.status]).toEqual([rol, permitidos.includes(rol) ? 200 : 403]);
      expect(llamadas()).toBe(antes + (permitidos.includes(rol) ? 1 : 0));
    }
  });
});

describe('las rutas nuevas no cambian las de antes', () => {
  it('el ciudadano sigue llegando a sus reportes y el técnico a sus trampas', async () => {
    expect((await pedir('/api/inspecciones/reportes/mios', 'GET', 'CIUDADANO')).status).toBe(200);
    expect((await pedir('/api/inspecciones', 'POST', 'TECNICO')).status).toBe(200);
    expect((await pedir('/api/trampas', 'GET', 'TECNICO')).status).toBe(200);
  });
});
