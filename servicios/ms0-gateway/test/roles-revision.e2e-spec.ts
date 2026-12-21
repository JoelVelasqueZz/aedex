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

const ID = '00000000-0000-4000-8000-000000000000';
const CAMBIO = JSON.stringify({ estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' });
const llamar = (metodo: string, ruta: string, rol?: string) =>
  fetch(gw.url + ruta, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(rol && { authorization: bearer(rol) }) },
    ...(metodo === 'PATCH' && { body: CAMBIO }),
  });

const RUTAS: [string, string][] = [
  ['GET', '/api/inspecciones/revision'],
  ['GET', '/api/inspecciones/revision?estado=RECIBIDO&limite=10'],
  ['GET', '/api/inspecciones/revision/resumen'],
  ['GET', `/api/inspecciones/revision/${ID}/foto`],
  ['PATCH', `/api/inspecciones/revision/${ID}`],
];

describe('/api/inspecciones/revision', () => {
  it.each(RUTAS)('%s %s sin token responde 401 y no llega al servicio', async (metodo, ruta) => {
    const antes = inspection.recibidas.length;
    expect((await llamar(metodo, ruta)).status).toBe(401);
    expect(inspection.recibidas.length).toBe(antes);
  });

  it.each(['CIUDADANO', 'TECNICO'])('%s recibe 403 en todas, también en lectura, y no llega al servicio', async (rol) => {
    const antes = inspection.recibidas.length;
    for (const [metodo, ruta] of RUTAS) expect([ruta, (await llamar(metodo, ruta, rol)).status]).toEqual([ruta, 403]);
    expect(inspection.recibidas.length).toBe(antes);
  });

  it.each(['SUPERVISOR', 'ADMIN'])('%s llega al servicio con su método y ruta', async (rol) => {
    for (const [metodo, ruta] of RUTAS) {
      expect([ruta, (await llamar(metodo, ruta, rol)).status]).toEqual([ruta, 200]);
      expect(inspection.recibidas.at(-1)).toMatchObject({ method: metodo, url: ruta });
    }
  });

  it('el PATCH llega con su cuerpo', async () => {
    await llamar('PATCH', `/api/inspecciones/revision/${ID}`, 'SUPERVISOR');
    expect(inspection.recibidas.at(-1)).toMatchObject({ bytes: Buffer.byteLength(CAMBIO) });
  });
});

describe('las reglas de /reportes no cambian', () => {
  it('supervisión sigue sin entrar a las rutas del ciudadano y el ciudadano sigue entrando', async () => {
    expect((await llamar('GET', '/api/inspecciones/reportes/mios', 'SUPERVISOR')).status).toBe(403);
    expect((await llamar('GET', '/api/inspecciones/reportes/mios', 'ADMIN')).status).toBe(403);
    expect((await llamar('GET', '/api/inspecciones/reportes/mios', 'CIUDADANO')).status).toBe(200);
  });

  it('un nombre parecido a «revision» no abre nada', async () => {
    expect((await llamar('GET', '/api/inspecciones/revisiones', 'CIUDADANO')).status).toBeLessThan(500);
    // cae en la regla general de /api/inspecciones (cualquier token válido); el servicio decide
    expect(inspection.recibidas.at(-1)?.url).toBe('/api/inspecciones/revisiones');
  });
});
