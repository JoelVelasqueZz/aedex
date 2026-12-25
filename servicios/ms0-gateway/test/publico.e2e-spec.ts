import { Logger } from '@nestjs/common';
import { StartedTestContainer } from 'testcontainers';
import { cargarConfig } from '../src/config';
import { bearer, Falso, Gateway, JWT_SECRET, levantarGateway, levantarRedis, puertoHost, servicioFalso } from './entorno';

jest.setTimeout(180_000);

const RUTAS = ['/api/publico/mapa', '/api/publico/contornos', '/api/publico/tendencia'];

describe('/api/publico: lo único que se reenvía sin token', () => {
  let redis: StartedTestContainer;
  let inspection: Falso;
  let datos: Falso;
  let gw: Gateway;
  let env: Record<string, string>;
  const pedir = (ruta: string, method = 'GET', rol?: string) =>
    fetch(gw.url + ruta, { method, headers: rol ? { authorization: bearer(rol) } : {} });
  const llegaron = () => inspection.recibidas.length + datos.recibidas.length;

  beforeAll(async () => {
    for (const metodo of ['log', 'warn', 'error'] as const) jest.spyOn(Logger.prototype, metodo).mockImplementation(() => undefined);
    const puerto = puertoHost();
    redis = await levantarRedis(puerto);
    [inspection, datos] = await Promise.all([servicioFalso('inspection'), servicioFalso('datos')]);
    env = {
      REDIS_HOST: redis.getHost(), REDIS_PORT: String(puerto), RATE_LIMIT_POR_MIN: '1000', RATE_LIMIT_PUBLICO_POR_MIN: '500',
      INSPECTION_SERVICE_URL: inspection.url, DATOS_SERVICE_URL: datos.url,
    };
    gw = await levantarGateway(env);
  });
  afterAll(async () => {
    delete process.env.RATE_LIMIT_PUBLICO_POR_MIN;
    await gw?.cerrar();
    await Promise.all([inspection?.cerrar(), datos?.cerrar()]);
    await redis?.stop();
  });

  it('GET y HEAD pasan sin token, cada una a su servicio', async () => {
    for (const ruta of RUTAS) {
      expect([ruta, (await pedir(ruta)).status]).toEqual([ruta, 200]);
      expect([ruta, (await pedir(ruta, 'HEAD')).status]).toEqual([ruta, 200]);
    }
    expect([...new Set(inspection.recibidas.map((r) => r.url))]).toEqual(RUTAS.slice(0, 2));
    expect([...new Set(datos.recibidas.map((r) => r.url))]).toEqual(RUTAS.slice(2));
  });

  it('un token vencido en el navegador no impide ver lo público', async () => {
    const r = await fetch(gw.url + RUTAS[0], { headers: { authorization: 'Bearer vencido' } });
    expect(r.status).toBe(200);
  });

  it('es de solo lectura: otros métodos dan 401 sin token y 403 con cualquiera, y no llegan', async () => {
    const antes = llegaron();
    for (const ruta of RUTAS) {
      for (const metodo of ['POST', 'PUT', 'PATCH', 'DELETE']) {
        expect([metodo, ruta, (await pedir(ruta, metodo)).status]).toEqual([metodo, ruta, 401]);
        expect([metodo, ruta, (await pedir(ruta, metodo, 'ADMIN')).status]).toEqual([metodo, ruta, 403]);
      }
    }
    expect(llegaron()).toBe(antes);
  });

  it('solo las rutas exactas: nada más se abre', async () => {
    const antes = llegaron();
    for (const ruta of ['/api/publico', '/api/publico/', '/api/publico/mapa/', '/api/publico/mapa/070150', '/api/publico/otra']) {
      expect([ruta, (await pedir(ruta)).status]).toEqual([ruta, 404]);
    }
    for (const ruta of ['/api/parroquias', '/api/parroquias/resumen', '/api/trampas', '/api/inspecciones', '/api/datos/series', '/api/datos/situacion/ciudadano']) {
      expect([ruta, (await pedir(ruta)).status]).toEqual([ruta, 401]);
    }
    expect(llegaron()).toBe(antes);
  });

  it('tiene su propio límite por IP, que no gasta el del login', async () => {
    await redis.exec(['redis-cli', 'flushall']);
    const otro = await levantarGateway({ ...env, RATE_LIMIT_PUBLICO_POR_MIN: '3' });
    try {
      const estados = [];
      for (const ruta of [...RUTAS, RUTAS[0]]) estados.push((await fetch(otro.url + ruta)).status);
      expect(estados).toEqual([200, 200, 200, 429]);
      // Quien tiene sesión sigue trabajando desde la misma IP
      expect((await fetch(`${otro.url}/api/parroquias`, { headers: { authorization: bearer('ADMIN') } })).status).toBe(200);
      const claves = (await redis.exec(['redis-cli', 'keys', 'ratelimit:*'])).output;
      expect(claves).toContain('ratelimit:publico:');
      expect(claves).not.toContain('ratelimit:login:');
    } finally {
      await otro.cerrar();
    }
  });

  it('sin la variable, el límite es de 120 por minuto', () => {
    expect(cargarConfig({ JWT_SECRET }).limitePublicoPorMin).toBe(120);
    expect(() => cargarConfig({ JWT_SECRET, RATE_LIMIT_PUBLICO_POR_MIN: '0' })).toThrow('RATE_LIMIT_PUBLICO_POR_MIN');
  });
});
