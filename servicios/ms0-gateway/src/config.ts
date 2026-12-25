/** Lo que la app móvil consulta al arrancar (GET /api/config/movil). Todo opcional: lo que falte no bloquea nada. */
export interface ConfigMovil {
  versionMinima: string;
  versionRecomendada: string;
  mantenimiento: { activo: boolean; mensaje: string; hasta: string };
  /** Solo 'FUERTE' enciende la tarjeta de El Niño en la app. */
  elNino: 'NO' | 'FUERTE';
  contacto: string;
}

export interface Config {
  port: number;
  jwtSecret: string;
  redis: { host: string; port: number; clave?: string };
  /** Orígenes a los que se permite llamar desde un navegador o WebView. */
  corsOrigins: string[];
  limitePorMin: number;
  /** Límite más estricto de login y registro. */
  limiteLoginPorMin: number;
  /** Límite de lo que se ve sin sesión; holgado para un aula que sale por una sola IP. */
  limitePublicoPorMin: number;
  maxBodyBytes: number;
  timeoutMs: number;
  /** Proxys de confianza delante del gateway: la IP del cliente sale de X-Forwarded-For. */
  saltosProxy: number;
  /** Solo presentación: false oculta la etiqueta «SIMULADO» en panel y app. */
  mostrarEtiquetaSimulado: boolean;
  movil: ConfigMovil;
  servicios: { auth: string; tag: string; inspection: string; notification: string; datos: string; ml: string; epi: string };
}

const ORIGENES =
  'http://127.0.0.1:4200,http://localhost:4200,http://localhost:8100,http://localhost:8088,' +
  'http://127.0.0.1:8088,https://localhost,capacitor://localhost';

const VERSION = /^\d+(\.\d+){0,2}$/;

/** Valores seguros: sin versión mínima, sin mantenimiento, sin aviso de El Niño. */
export function configMovil(env: NodeJS.ProcessEnv): ConfigMovil {
  const version = (k: string) => (VERSION.test(env[k]?.trim() ?? '') ? env[k]!.trim() : '0.0.0');
  const texto = (k: string, max: number) => (env[k] ?? '').trim().slice(0, max);
  const hasta = new Date(texto('MANTENIMIENTO_HASTA', 40));
  return {
    versionMinima: version('APP_VERSION_MINIMA'),
    versionRecomendada: version('APP_VERSION_RECOMENDADA'),
    mantenimiento: {
      activo: env.MANTENIMIENTO_ACTIVO?.trim().toLowerCase() === 'true',
      mensaje: texto('MANTENIMIENTO_MENSAJE', 280),
      hasta: Number.isNaN(hasta.getTime()) ? '' : hasta.toISOString(),
    },
    elNino: env.EL_NINO_ESTADO?.trim().toUpperCase() === 'FUERTE' ? 'FUERTE' : 'NO',
    contacto: texto('CONTACTO_APP', 120),
  };
}

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const numero = (k: string, porDefecto: number): number => {
    const n = Number(env[k] || porDefecto);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`${k} debe ser un número mayor que 0`);
    return n;
  };
  const url = (k: string, porDefecto: string) => (env[k] || porDefecto).replace(/\/+$/, '');
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) throw new Error('Falta la variable de entorno JWT_SECRET');
  if (Buffer.byteLength(jwtSecret, 'utf8') < 32) throw new Error('JWT_SECRET debe tener al menos 32 bytes');

  const saltosProxy = Number(env.TRUST_PROXY_HOPS || 0);
  if (!Number.isInteger(saltosProxy) || saltosProxy < 0) throw new Error('TRUST_PROXY_HOPS debe ser un entero desde 0');

  return {
    port: numero('PORT', 3000),
    jwtSecret,
    redis: {
      host: env.REDIS_HOST || 'localhost',
      port: numero('REDIS_PORT', 6380),
      clave: env.REDIS_PASSWORD || undefined,
    },
    corsOrigins: (env.CORS_ORIGINS || ORIGENES).split(',').map((o) => o.trim()).filter(Boolean),
    limitePorMin: numero('RATE_LIMIT_POR_MIN', 300),
    limiteLoginPorMin: numero('RATE_LIMIT_LOGIN_POR_MIN', 10),
    limitePublicoPorMin: numero('RATE_LIMIT_PUBLICO_POR_MIN', 120),
    maxBodyBytes: numero('GATEWAY_MAX_BODY_BYTES', 6 * 1024 * 1024),
    timeoutMs: numero('GATEWAY_TIMEOUT_MS', 15_000),
    saltosProxy,
    // Solo «false» la apaga: un valor mal escrito la deja puesta
    mostrarEtiquetaSimulado: env.MOSTRAR_ETIQUETA_SIMULADO?.trim().toLowerCase() !== 'false',
    movil: configMovil(env),
    servicios: {
      auth: url('AUTH_SERVICE_URL', 'http://localhost:8081'),
      tag: url('TAG_SERVICE_URL', 'http://localhost:8082'),
      inspection: url('INSPECTION_SERVICE_URL', 'http://localhost:8083'),
      notification: url('NOTIFICATION_SERVICE_URL', 'http://localhost:8084'),
      datos: url('DATOS_SERVICE_URL', 'http://localhost:8086'),
      ml: url('ML_SERVICE_URL', 'http://localhost:8087'),
      epi: url('EPI_SERVICE_URL', 'http://localhost:8085'),
    },
  };
}
