import { Logger } from '@nestjs/common';
import http from 'node:http';
import { StartedTestContainer } from 'testcontainers';
import { bearer, eventualmente, Falso, Gateway, levantarGateway, levantarRedis, puertoHost, puertoLibre, servicioFalso } from './entorno';

jest.setTimeout(180_000);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const logs: string[] = [];
const falsos: Record<string, Falso> = {};
let redis: StartedTestContainer;
let gw: Gateway;
let base: Record<string, string>;

beforeAll(async () => {
  for (const metodo of ['log', 'warn', 'error'] as const) {
    jest.spyOn(Logger.prototype, metodo).mockImplementation((...m: unknown[]) => void logs.push(String(m[0])));
  }
  const puertoRedis = puertoHost();
  redis = await levantarRedis(puertoRedis);
  for (const n of ['auth', 'tag', 'inspection', 'notification', 'datos', 'ml', 'epi']) falsos[n] = await servicioFalso(n);
  base = {
    REDIS_HOST: redis.getHost(),
    REDIS_PORT: String(puertoRedis),
    AUTH_SERVICE_URL: falsos.auth.url,
    TAG_SERVICE_URL: falsos.tag.url,
    INSPECTION_SERVICE_URL: falsos.inspection.url,
    NOTIFICATION_SERVICE_URL: falsos.notification.url,
    DATOS_SERVICE_URL: falsos.datos.url,
    ML_SERVICE_URL: falsos.ml.url,
    EPI_SERVICE_URL: falsos.epi.url,
    CORS_ORIGINS: 'http://127.0.0.1:4200,https://localhost',
    RATE_LIMIT_POR_MIN: '1000',
    RATE_LIMIT_LOGIN_POR_MIN: '1000',
    GATEWAY_MAX_BODY_BYTES: '2000',
    GATEWAY_TIMEOUT_MS: '400',
  };
  gw = await levantarGateway(base);
});

afterAll(async () => {
  await gw?.cerrar();
  await Promise.all(Object.values(falsos).map((f) => f.cerrar()));
  await redis?.stop();
});

const pedir = (ruta: string, init: RequestInit = {}, url = gw.url) =>
  fetch(url + ruta, { ...init, headers: { authorization: bearer(), ...(init.headers as object) } });

describe('rutas', () => {
  it.each([
    ['/api/auth/me', 'auth'],
    ['/api/zonas', 'tag'],
    ['/api/objetos/abc', 'tag'],
    ['/api/etiquetas/verificar', 'tag'],
    ['/api/inspecciones?zona_id=z-1', 'inspection'],
    ['/api/trampas', 'inspection'],
    ['/api/geolab/geojson?capas=focos', 'inspection'],
    ['/api/notificaciones', 'notification'],
    ['/api/datos/series?provincia=EL_ORO', 'datos'],
    ['/api/ml/pronostico', 'ml'],
    ['/api/epi/indicadores', 'epi'],
  ])('%s va a %s-service sin reescribir la ruta', async (ruta, servicio) => {
    const r = await pedir(ruta);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ servicio, url: ruta });
  });

  it('una ruta desconocida responde 404', async () => {
    expect((await pedir('/api/otra')).status).toBe(404);
    expect((await pedir('/api/zonasx')).status).toBe(404);
  });

  it('GET /health no pide token', async () => {
    const r = await fetch(`${gw.url}/health`);
    expect(await r.json()).toEqual({ status: 'ok' });
  });
});

describe('token y cabeceras', () => {
  it('pasa Authorization intacta y quita las cookies', async () => {
    const token = bearer('ADMIN');
    await pedir('/api/zonas', { headers: { authorization: token, cookie: `s=${'x'.repeat(9000)}` } });
    const llego = falsos.tag.recibidas.at(-1)!.headers;
    expect(llego.authorization).toBe(token);
    expect(llego.cookie).toBeUndefined();
  });

  it('añade su IP observada al final de X-Forwarded-For, detrás de lo que mande el cliente', async () => {
    const llego = () => falsos.inspection.recibidas.at(-1)!.headers['x-forwarded-for'];
    await pedir('/api/inspecciones');
    expect(llego()).toBe('127.0.0.1');
    await pedir('/api/inspecciones', { headers: { 'x-forwarded-for': '1.2.3.4' } });
    expect(String(llego()).split(',')).toEqual(['1.2.3.4', '127.0.0.1']);
  });

  it.each([
    ['sin token', ''],
    ['con un token inventado', 'Bearer abc.def.ghi'],
    ['con un token vencido', bearer('ADMIN', '-10s')],
  ])('responde 401 %s y no llama al servicio', async (_, authorization) => {
    const antes = falsos.tag.recibidas.length;
    const r = await pedir('/api/zonas', { headers: { authorization } });
    expect(r.status).toBe(401);
    expect(falsos.tag.recibidas.length).toBe(antes);
  });

  it('login y registro no piden token', async () => {
    for (const ruta of ['/api/auth/login', '/api/auth/register']) {
      const r = await fetch(gw.url + ruta, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      expect(r.status).toBe(200);
    }
    expect((await fetch(`${gw.url}/api/auth/users`, { method: 'POST' })).status).toBe(401);
  });

  it('entrar con Google no pide token, y solo esas dos rutas por POST', async () => {
    const sinToken = (ruta: string, method: string) =>
      fetch(gw.url + ruta, { method, ...(method === 'POST' && { headers: { 'content-type': 'application/json' }, body: '{}' }) });
    for (const ruta of ['/api/auth/google/inicio', '/api/auth/google']) {
      const r = await sinToken(ruta, 'POST');
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ servicio: 'auth', url: ruta });
      expect((await sinToken(ruta, 'GET')).status).toBe(401);
    }
    expect((await sinToken('/api/auth/google/otra', 'POST')).status).toBe(401);
    expect((await sinToken('/api/auth/me', 'GET')).status).toBe(401);
    expect((await sinToken('/api/auth/me/verificar', 'POST')).status).toBe(401);
  });

  it('genera un id de correlación, o respeta el que sea un UUID', async () => {
    const nuevo = (await pedir('/api/zonas', { headers: { 'x-correlation-id': 'basura<script>' } })).headers.get('x-correlation-id')!;
    expect(nuevo).toMatch(UUID);
    expect(falsos.tag.recibidas.at(-1)!.headers['x-correlation-id']).toBe(nuevo);

    const propio = '11111111-2222-3333-4444-555555555555';
    const r = await pedir('/api/zonas', { headers: { 'x-correlation-id': propio } });
    expect(r.headers.get('x-correlation-id')).toBe(propio);
  });

  it('registra la petición sin token, sin query y sin correo', async () => {
    const token = bearer();
    logs.length = 0;
    const r = await pedir('/api/zonas?email=persona@test.ec', { headers: { authorization: token } });
    const id = r.headers.get('x-correlation-id')!;
    const linea = await eventualmente(() => {
      const l = logs.find((x) => x.includes(id));
      expect(l).toContain('GET /api/zonas');
      expect(l).toContain('200');
      return l!;
    });
    expect(linea).not.toContain('?');
    expect(logs.join('\n')).not.toContain(token.slice(7));
    expect(logs.join('\n')).not.toContain('persona@test.ec');
  });
});

describe('roles en datos y pronóstico', () => {
  const con = (ruta: string, rol: string, method = 'GET') => pedir(ruta, { method, headers: { authorization: bearer(rol) } });

  it('el ciudadano solo llega a su tarjeta', async () => {
    expect((await con('/api/datos/situacion/ciudadano', 'CIUDADANO')).status).toBe(200);
    for (const ruta of ['/api/datos/situacion', '/api/datos/situacion/ciudadano/otra', '/api/datos/series', '/api/ml/riesgo']) {
      expect((await con(ruta, 'CIUDADANO')).status).toBe(403);
    }
  });

  it('leer exige supervisor o administrador; escribir, administrador', async () => {
    expect((await con('/api/ml/riesgo', 'TECNICO')).status).toBe(403);
    expect((await con('/api/epi/indicadores', 'SUPERVISOR')).status).toBe(200);
    expect((await con('/api/epi/indicadores', 'CIUDADANO')).status).toBe(403);
    expect((await con('/api/epi/indicadores', 'TECNICO')).status).toBe(403);
    expect((await con('/api/ml/riesgo', 'ADMIN')).status).toBe(200);
    expect((await con('/api/ml/entrenar', 'SUPERVISOR', 'POST')).status).toBe(403);
    expect((await con('/api/datos/ingestas', 'SUPERVISOR', 'POST')).status).toBe(403);
    expect((await con('/api/ml/entrenar', 'ADMIN', 'POST')).status).toBe(200);
  });
});

describe('CORS y cabeceras de seguridad', () => {
  const preflight = (origin: string) =>
    fetch(`${gw.url}/api/zonas`, {
      method: 'OPTIONS',
      headers: { origin, 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' },
    });

  it('permite los orígenes configurados (preflight sin token)', async () => {
    const r = await preflight('http://127.0.0.1:4200');
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:4200');
    expect(r.headers.get('access-control-allow-headers')).toContain('authorization');
  });

  it('no autoriza otros orígenes', async () => {
    expect((await preflight('http://malo.example')).headers.get('access-control-allow-origin')).toBeNull();
  });

  it('expone X-Total-Count y añade las cabeceras de Helmet', async () => {
    const r = await pedir('/api/inspecciones', { headers: { origin: 'https://localhost' } });
    expect(r.headers.get('access-control-expose-headers')).toContain('X-Total-Count');
    expect(r.headers.get('x-total-count')).toBe('42');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('x-powered-by')).toBeNull();
  });
});

describe('tamaño del cuerpo', () => {
  const enviar = (bytes: number) => pedir('/api/inspecciones', { method: 'POST', body: 'x'.repeat(bytes) });

  it('pasa el cuerpo completo cuando cabe', async () => {
    expect((await enviar(2000)).status).toBe(200);
    expect(falsos.inspection.recibidas.at(-1)!.bytes).toBe(2000);
  });

  it('413 si Content-Length supera el máximo', async () => {
    const antes = falsos.inspection.recibidas.length;
    expect((await enviar(2001)).status).toBe(413);
    expect(falsos.inspection.recibidas.length).toBe(antes);
  });

  const porTrozos = (trozos: number) =>
    new Promise<number>((ok, mal) => {
      const req = http.request(`${gw.url}/api/inspecciones`, { method: 'POST', headers: { authorization: bearer() } });
      req.on('response', (r) => {
        r.resume();
        ok(r.statusCode!);
      });
      req.on('error', mal);
      for (let i = 0; i < trozos; i++) req.write('x'.repeat(500)); // sin Content-Length
      req.end();
    });

  it('cuerpo por trozos: pasa si cabe y 413 si no', async () => {
    expect(await porTrozos(4)).toBe(200);
    expect(falsos.inspection.recibidas.at(-1)!.bytes).toBe(2000);
    expect(await porTrozos(10)).toBe(413);
  });
});

describe('servicio que no responde bien', () => {
  const cuerpo = (servicio: string, statusCode: number) => ({ statusCode, servicio, error: expect.any(String) });

  it('503 si está apagado', async () => {
    const otro = await levantarGateway({ ...base, TAG_SERVICE_URL: `http://127.0.0.1:${await puertoLibre()}` });
    const r = await pedir('/api/zonas', { headers: { origin: 'https://localhost' } }, otro.url);
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ ...cuerpo('tag-service', 503), correlacion: r.headers.get('x-correlation-id') });
    expect(r.headers.get('access-control-allow-origin')).toBe('https://localhost');
    await otro.cerrar();
  });

  it('502 si contesta algo que no es HTTP', async () => {
    const r = await pedir('/api/zonas?modo=roto');
    expect(r.status).toBe(502);
    expect(await r.json()).toMatchObject(cuerpo('tag-service', 502));
  });

  it('504 si tarda más del tiempo de espera', async () => {
    const r = await pedir('/api/zonas?modo=lento');
    expect(r.status).toBe(504);
    expect(await r.json()).toMatchObject(cuerpo('tag-service', 504));
  });

  it('el SSE no tiene tiempo de espera y se cierra arriba al irse el cliente', async () => {
    const control = new AbortController();
    const r = await pedir('/api/notificaciones/stream', { signal: control.signal });
    const lector = r.body!.getReader();
    let texto = '';
    while (!texto.includes('dos')) {
      const { value, done } = await lector.read();
      expect(done).toBe(false);
      texto += Buffer.from(value!).toString();
    }
    expect(falsos.notification.sseAbiertas()).toBe(1);
    control.abort();
    await eventualmente(() => expect(falsos.notification.sseAbiertas()).toBe(0));
  });
});

describe('límite de peticiones', () => {
  let limitado: Gateway;
  let env: Record<string, string>;
  let puerto: number;
  let propio: StartedTestContainer;

  const login = () => fetch(`${limitado.url}/api/auth/login`, { method: 'POST', body: '{}' });
  const zonas = () => pedir('/api/zonas', {}, limitado.url);

  beforeAll(async () => {
    puerto = puertoHost();
    propio = await levantarRedis(puerto);
    env = { ...base, REDIS_PORT: String(puerto), RATE_LIMIT_POR_MIN: '8', RATE_LIMIT_LOGIN_POR_MIN: '3' };
    limitado = await levantarGateway(env);
  });

  afterAll(async () => {
    await limitado?.cerrar();
    await propio?.stop();
  });

  it('429 en el login antes que en el resto', async () => {
    const estados = [];
    for (let i = 0; i < 4; i++) estados.push((await login()).status);
    expect(estados).toEqual([200, 200, 200, 429]);
    expect((await zonas()).status).toBe(200);
    const resto = [];
    for (let i = 0; i < 8; i++) resto.push((await zonas()).status);
    expect(resto.at(-1)).toBe(429);
  });

  it('entrar con Google comparte el límite del login; pedir el inicio no', async () => {
    const otro = await levantarGateway({ ...env, REDIS_HOST: redis.getHost(), REDIS_PORT: base.REDIS_PORT, RATE_LIMIT_POR_MIN: '1000' });
    const post = async (ruta: string) => (await fetch(`${otro.url}/api/auth/${ruta}`, { method: 'POST', body: '{}' })).status;
    try {
      const inicios = [];
      for (let i = 0; i < 6; i++) inicios.push(await post('google/inicio'));
      expect(inicios).toEqual(Array(6).fill(200));
      // El contador de login de este Redis ya puede traer peticiones de otras pruebas: se agota y se comprueba que es el mismo
      let ultimo = 200;
      for (let i = 0; i < 4; i++) ultimo = await post('google');
      expect(ultimo).toBe(429);
      expect(await post('login')).toBe(429);
      expect(await post('google/inicio')).toBe(200);
    } finally {
      await otro.cerrar();
    }
  });

  it('si Redis cae deja pasar, avisa una vez y vuelve a limitar al regresar', async () => {
    logs.length = 0;
    await propio.stop();

    const sinRedis = [];
    for (let i = 0; i < 12; i++) sinRedis.push((await login()).status);
    expect(sinRedis).toEqual(Array(12).fill(200));
    expect((await zonas()).status).toBe(200);
    expect((await fetch(`${limitado.url}/health`)).status).toBe(200);
    expect(logs.filter((l) => l.includes('límite de peticiones desactivado'))).toHaveLength(1);

    propio = await levantarRedis(puerto);
    await eventualmente(async () => expect((await login()).status).toBe(429), 30_000);
    expect(logs.filter((l) => l.includes('límite de peticiones restablecido'))).toHaveLength(1);
  });

  it('arranca aunque Redis no esté', async () => {
    const otro = await levantarGateway({ ...env, REDIS_PORT: String(await puertoLibre()) });
    expect((await pedir('/api/zonas', {}, otro.url)).status).toBe(200);
    await otro.cerrar();
  });
});
