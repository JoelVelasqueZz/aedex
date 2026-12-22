import { Logger } from '@nestjs/common';
import { StartedTestContainer } from 'testcontainers';
import { bearer, Falso, Gateway, levantarGateway, levantarRedis, puertoHost, servicioFalso } from './entorno';

jest.setTimeout(180_000);

let ml: Falso;
let epi: Falso;
let redis: StartedTestContainer;
let gw: Gateway;

beforeAll(async () => {
  for (const metodo of ['log', 'warn', 'error'] as const) jest.spyOn(Logger.prototype, metodo).mockImplementation(() => undefined);
  const puerto = puertoHost();
  redis = await levantarRedis(puerto);
  ml = await servicioFalso('ml');
  epi = await servicioFalso('epi');
  gw = await levantarGateway({
    REDIS_HOST: redis.getHost(),
    REDIS_PORT: String(puerto),
    ML_SERVICE_URL: ml.url,
    EPI_SERVICE_URL: epi.url,
    RATE_LIMIT_POR_MIN: '1000',
  });
});

afterAll(async () => {
  await gw?.cerrar();
  await ml?.cerrar();
  await epi?.cerrar();
  await redis?.stop();
});

const get = (ruta: string, rol?: string) =>
  fetch(gw.url + ruta, { headers: rol ? { authorization: bearer(rol) } : {} });

const ROLES = ['CIUDADANO', 'TECNICO', 'SUPERVISOR', 'ADMIN'];

describe('/api/ml/semaforo', () => {
  it('sin token responde 401 y no llega al servicio', async () => {
    const antes = ml.recibidas.length;
    expect((await get('/api/ml/semaforo')).status).toBe(401);
    expect(ml.recibidas.length).toBe(antes);
  });

  it.each(ROLES)('%s llega al servicio con su consulta', async (rol) => {
    expect((await get('/api/ml/semaforo?provincia=EL_ORO', rol)).status).toBe(200);
    expect(ml.recibidas.at(-1)).toMatchObject({ method: 'GET', url: '/api/ml/semaforo?provincia=EL_ORO' });
  });

  it('no abre el resto de /api/ml a ciudadanos ni técnicos, ni subrutas del semáforo', async () => {
    const antes = ml.recibidas.length;
    for (const ruta of ['/api/ml/pronostico', '/api/ml/riesgo', '/api/ml/modelo', '/api/ml/semaforo/x']) {
      for (const rol of ['CIUDADANO', 'TECNICO']) expect([ruta, rol, (await get(ruta, rol)).status]).toEqual([ruta, rol, 403]);
    }
    expect(ml.recibidas.length).toBe(antes);
  });

  it('solo se lee: un POST de un ciudadano al semáforo no pasa', async () => {
    const antes = ml.recibidas.length;
    const r = await fetch(gw.url + '/api/ml/semaforo', { method: 'POST', headers: { authorization: bearer('CIUDADANO') } });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(ml.recibidas.length).toBe(antes);
  });
});

describe('/api/epi/canton/semana', () => {
  it('sin token responde 401', async () => {
    const antes = epi.recibidas.length;
    expect((await get('/api/epi/canton/semana?canton=Machala')).status).toBe(401);
    expect(epi.recibidas.length).toBe(antes);
  });

  it.each(ROLES)('%s llega al servicio', async (rol) => {
    expect((await get('/api/epi/canton/semana?canton=Machala', rol)).status).toBe(200);
    expect(epi.recibidas.at(-1)).toMatchObject({ method: 'GET', url: '/api/epi/canton/semana?canton=Machala' });
  });

  it('el resto de /api/epi sigue cerrado a ciudadanos y técnicos', async () => {
    const antes = epi.recibidas.length;
    for (const ruta of ['/api/epi/indicadores', '/api/epi/ranking', '/api/epi/canton/semana/x', '/api/epi/canton']) {
      for (const rol of ['CIUDADANO', 'TECNICO']) expect([ruta, rol, (await get(ruta, rol)).status]).toEqual([ruta, rol, 403]);
    }
    expect(epi.recibidas.length).toBe(antes);
  });
});

describe('/api/trampas/ultimas-lecturas', () => {
  let inspection: Falso;
  let gw2: Gateway;
  let redis2: StartedTestContainer;

  beforeAll(async () => {
    const puerto = puertoHost();
    redis2 = await levantarRedis(puerto);
    inspection = await servicioFalso('inspection');
    gw2 = await levantarGateway({
      REDIS_HOST: redis2.getHost(), REDIS_PORT: String(puerto), INSPECTION_SERVICE_URL: inspection.url, RATE_LIMIT_POR_MIN: '1000',
    });
  });
  afterAll(async () => {
    await gw2?.cerrar();
    await inspection?.cerrar();
    await redis2?.stop();
  });

  const pedir = (rol?: string, metodo = 'GET') =>
    fetch(gw2.url + '/api/trampas/ultimas-lecturas', { method: metodo, headers: rol ? { authorization: bearer(rol) } : {} });

  it.each(['TECNICO', 'SUPERVISOR', 'ADMIN'])('%s llega al servicio', async (rol) => {
    expect((await pedir(rol)).status).toBe(200);
    expect(inspection.recibidas.at(-1)).toMatchObject({ method: 'GET', url: '/api/trampas/ultimas-lecturas' });
  });

  it('un ciudadano (403) y sin token (401) no llegan al servicio; escribir tampoco', async () => {
    const antes = inspection.recibidas.length;
    expect((await pedir('CIUDADANO')).status).toBe(403);
    expect((await pedir()).status).toBe(401);
    expect((await pedir('ADMIN', 'POST')).status).toBe(403);
    expect(inspection.recibidas.length).toBe(antes);
  });
});
