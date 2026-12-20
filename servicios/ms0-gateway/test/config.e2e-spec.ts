import { Logger } from '@nestjs/common';
import { StartedTestContainer } from 'testcontainers';
import { cargarConfig } from '../src/config';
import { Gateway, JWT_SECRET, levantarGateway, levantarRedis, puertoHost } from './entorno';

jest.setTimeout(180_000);

describe('MOSTRAR_ETIQUETA_SIMULADO', () => {
  const leer = (valor?: string) =>
    cargarConfig({ JWT_SECRET, MOSTRAR_ETIQUETA_SIMULADO: valor }).mostrarEtiquetaSimulado;

  it.each([undefined, '', 'true', 'TRUE', 'flase', '0', 'no'])('con %p la etiqueta se muestra', (valor) => {
    expect(leer(valor)).toBe(true);
  });

  it.each(['false', 'FALSE', ' false '])('solo %p la apaga', (valor) => {
    expect(leer(valor)).toBe(false);
  });
});

describe('GET /api/config', () => {
  let redis: StartedTestContainer;
  let env: Record<string, string>;
  const abiertos: Gateway[] = [];

  const levantar = async (extra: Record<string, string>) => {
    const gw = await levantarGateway({ ...env, ...extra });
    abiertos.push(gw);
    return gw;
  };

  beforeAll(async () => {
    for (const metodo of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, metodo).mockImplementation(() => undefined);
    }
    const puerto = puertoHost();
    redis = await levantarRedis(puerto);
    env = { REDIS_HOST: redis.getHost(), REDIS_PORT: String(puerto), RATE_LIMIT_POR_MIN: '1000' };
  });

  afterAll(async () => {
    delete process.env.MOSTRAR_ETIQUETA_SIMULADO;
    await Promise.all(abiertos.map((g) => g.cerrar()));
    await redis?.stop();
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('con %s, sin token, responde solo ese booleano', async (valor, esperado) => {
    const gw = await levantar({ MOSTRAR_ETIQUETA_SIMULADO: valor });
    const r = await fetch(`${gw.url}/api/config`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ mostrarEtiquetaSimulado: esperado });
    expect(r.headers.get('cache-control')).toBe('no-cache');
  });

  it('es de solo lectura', async () => {
    const gw = await levantar({});
    expect((await fetch(`${gw.url}/api/config`, { method: 'POST' })).status).toBe(404);
  });

  it('cuenta para el límite general, también con barra final o mayúsculas', async () => {
    await redis.exec(['redis-cli', 'flushall']);
    const gw = await levantar({ RATE_LIMIT_POR_MIN: '3' });
    const estados = [];
    for (const ruta of ['/api/config', '/api/config/', '/API/Config', '/api/config']) {
      estados.push((await fetch(gw.url + ruta)).status);
    }
    expect(estados).toEqual([200, 200, 200, 429]);
  });
});
