import { Logger } from '@nestjs/common';
import { StartedTestContainer } from 'testcontainers';
import { cargarConfig, configMovil } from '../src/config';
import { Gateway, JWT_SECRET, levantarGateway, levantarRedis, puertoHost } from './entorno';

jest.setTimeout(180_000);

describe('configMovil (valores de las variables de entorno)', () => {
  it('sin nada configurado no bloquea la app ni enciende avisos', () => {
    expect(configMovil({})).toEqual({
      versionMinima: '0.0.0',
      versionRecomendada: '0.0.0',
      mantenimiento: { activo: false, mensaje: '', hasta: '' },
      elNino: 'NO',
      contacto: '',
    });
  });

  it('toma lo válido', () => {
    const c = configMovil({
      APP_VERSION_MINIMA: '0.2.0',
      APP_VERSION_RECOMENDADA: ' 0.3 ',
      MANTENIMIENTO_ACTIVO: 'TRUE',
      MANTENIMIENTO_MENSAJE: 'Actualizamos los datos.',
      MANTENIMIENTO_HASTA: '2026-12-20T22:00:00-05:00',
      EL_NINO_ESTADO: 'fuerte',
      CONTACTO_APP: 'equipo@example.test',
    });
    expect(c).toEqual({
      versionMinima: '0.2.0',
      versionRecomendada: '0.3',
      mantenimiento: { activo: true, mensaje: 'Actualizamos los datos.', hasta: '2026-12-21T03:00:00.000Z' },
      elNino: 'FUERTE',
      contacto: 'equipo@example.test',
    });
  });

  it.each(['v1', '1.2.3.4', 'latest', '1..2', '-1.0.0'])('la versión %p mal escrita vale 0.0.0, no bloquea', (v) => {
    expect(configMovil({ APP_VERSION_MINIMA: v }).versionMinima).toBe('0.0.0');
  });

  it.each(['', 'si', '1', 'false', 'flase'])('el mantenimiento solo se enciende con «true» (no con %p)', (v) => {
    expect(configMovil({ MANTENIMIENTO_ACTIVO: v }).mantenimiento.activo).toBe(false);
  });

  it.each(['NO', '', 'MODERADO', 'fuertee'])('El Niño solo es FUERTE si se escribe FUERTE (no %p)', (v) => {
    expect(configMovil({ EL_NINO_ESTADO: v }).elNino).toBe('NO');
  });

  it('una fecha inválida se descarta y los textos largos se recortan', () => {
    const c = configMovil({ MANTENIMIENTO_HASTA: 'mañana', MANTENIMIENTO_MENSAJE: 'x'.repeat(500), CONTACTO_APP: 'y'.repeat(500) });
    expect(c.mantenimiento.hasta).toBe('');
    expect(c.mantenimiento.mensaje).toHaveLength(280);
    expect(c.contacto).toHaveLength(120);
  });

  it('cargarConfig lo incluye', () => {
    expect(cargarConfig({ JWT_SECRET, EL_NINO_ESTADO: 'FUERTE' }).movil.elNino).toBe('FUERTE');
  });
});

describe('GET /api/config/movil', () => {
  let redis: StartedTestContainer;
  let env: Record<string, string>;
  const abiertos: Gateway[] = [];

  // levantarGateway deja las variables en process.env: cada prueba parte limpia
  const VARIABLES = ['APP_VERSION_MINIMA', 'APP_VERSION_RECOMENDADA', 'MANTENIMIENTO_ACTIVO', 'MANTENIMIENTO_MENSAJE', 'MANTENIMIENTO_HASTA', 'EL_NINO_ESTADO', 'CONTACTO_APP'];
  const limpiar = () => VARIABLES.forEach((k) => delete process.env[k]);

  const levantar = async (extra: Record<string, string>) => {
    limpiar();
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
    limpiar();
    await Promise.all(abiertos.map((g) => g.cerrar()));
    await redis?.stop();
  });

  it('es pública: sin token responde lo configurado, sin cache', async () => {
    const gw = await levantar({ APP_VERSION_MINIMA: '0.2.0', MANTENIMIENTO_ACTIVO: 'true', MANTENIMIENTO_MENSAJE: 'Vuelve en un rato' });
    const r = await fetch(`${gw.url}/api/config/movil`);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-cache');
    const cuerpo = (await r.json()) as Record<string, any>;
    expect(cuerpo.versionMinima).toBe('0.2.0');
    expect(cuerpo.mantenimiento).toMatchObject({ activo: true, mensaje: 'Vuelve en un rato' });
    expect(Object.keys(cuerpo).sort()).toEqual(['contacto', 'elNino', 'mantenimiento', 'versionMinima', 'versionRecomendada']);
  });

  it('sin variables responde los valores seguros', async () => {
    const gw = await levantar({});
    expect(await (await fetch(`${gw.url}/api/config/movil`)).json()).toMatchObject({
      versionMinima: '0.0.0', elNino: 'NO', mantenimiento: { activo: false },
    });
  });

  it('es de solo lectura y /api/config sigue devolviendo solo su booleano', async () => {
    const gw = await levantar({});
    expect((await fetch(`${gw.url}/api/config/movil`, { method: 'POST' })).status).toBe(404);
    expect(await (await fetch(`${gw.url}/api/config`)).json()).toEqual({ mostrarEtiquetaSimulado: true });
  });

  it('cuenta para el límite general', async () => {
    await redis.exec(['redis-cli', 'flushall']);
    const gw = await levantar({ RATE_LIMIT_POR_MIN: '2' });
    const estados = [];
    for (let i = 0; i < 3; i++) estados.push((await fetch(`${gw.url}/api/config/movil`)).status);
    expect(estados).toEqual([200, 200, 429]);
  });
});
