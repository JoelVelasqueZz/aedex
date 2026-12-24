export const CONFIG = Symbol('CONFIG');

export interface Config {
  port: number;
  /** `geolab` es la base del laboratorio geográfico (datos simulados). */
  mongo: { uri: string; base: string; geolab: string };
  redis: { host: string; port: number; clave?: string };
  jwtSecret: string;
  /** URL de tag-service, para verificar la firma de las etiquetas. */
  tagServiceUrl: string;
  geocercaMetros: number;
  /** Carpeta con los límites, y si se cargan además las parroquias urbanas de la Prefectura. */
  parroquias: { carpeta: string; urbanas: boolean };
  /** Proxies delante del servicio cuyo X-Forwarded-For se cree. */
  saltosProxy: number;
  /** Reportes ciudadanos admitidos al día. */
  reportes: { porUsuario: number; porIp: number };
  maxDiasOffline: number;
  /** Clave HMAC de los ids en la participación ciudadana; sin ella no se usa Redis. */
  participacionSecreto?: string;
  /** Cada cuánto se reintentan los eventos pendientes de eventos:tags. */
  reintentoMs: number;
  /** Cada cuánto se republican las inspecciones sin evento publicado. */
  outboxMs: number;
}

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const requerida = (k: string): string => {
    const v = env[k];
    if (!v) throw new Error(`Falta la variable de entorno ${k}`);
    return v;
  };
  const numero = (k: string, porDefecto: number): number => {
    const n = Number(env[k] || porDefecto);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`${k} debe ser un número mayor que 0`);
    return n;
  };
  const saltosProxy = Number(env.TRUST_PROXY_HOPS || 1);
  if (!Number.isInteger(saltosProxy) || saltosProxy < 0) {
    throw new Error('TRUST_PROXY_HOPS debe ser un entero desde 0');
  }
  const jwtSecret = requerida('JWT_SECRET');
  if (Buffer.byteLength(jwtSecret, 'utf8') < 32) throw new Error('JWT_SECRET debe tener al menos 32 bytes');

  const participacionSecreto = env.PARTICIPACION_HMAC_SECRET || undefined;
  if (participacionSecreto && Buffer.byteLength(participacionSecreto, 'utf8') < 32) {
    throw new Error('PARTICIPACION_HMAC_SECRET debe tener al menos 32 bytes');
  }

  const base = env.INSPECTION_DB_NAME || 'inspection_db';
  const geolab = env.GEOLAB_DB_NAME || 'vectortrack_geolab';
  if (geolab === base) throw new Error('GEOLAB_DB_NAME no puede ser la base de inspecciones');

  return {
    port: numero('PORT', 3000),
    mongo: { uri: requerida('INSPECTION_MONGO_URI'), base, geolab },
    redis: {
      host: env.REDIS_HOST || 'localhost',
      port: numero('REDIS_PORT', 6380),
      clave: env.REDIS_PASSWORD || undefined,
    },
    jwtSecret,
    participacionSecreto,
    tagServiceUrl: (env.TAG_SERVICE_URL || 'http://localhost:8082').replace(/\/+$/, ''),
    geocercaMetros: numero('GEOCERCA_METROS', 30),
    parroquias: { carpeta: env.PARROQUIAS_DIR || 'datos', urbanas: env.PARROQUIAS_URBANAS === 'si' },
    saltosProxy,
    reportes: {
      porUsuario: numero('REPORTES_LIMITE_USUARIO_DIA', 10),
      porIp: numero('REPORTES_LIMITE_IP_DIA', 30),
    },
    maxDiasOffline: numero('MAX_DIAS_OFFLINE', 7),
    reintentoMs: numero('REINTENTO_MS', 30_000),
    outboxMs: numero('OUTBOX_MS', 30_000),
  };
}
