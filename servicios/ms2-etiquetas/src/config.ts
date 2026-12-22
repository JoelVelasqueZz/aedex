export const CONFIG = Symbol('CONFIG');

/** Corta para que la URL grabada en el NFC no pase de 100 caracteres. */
export const BASE_URL_POR_DEFECTO = 'https://vt.ec';

/** El GPS de un teléfono a cielo abierto suele dar menos de 10 m. */
export const PRECISION_POR_DEFECTO_M = 15;

export interface Config {
  port: number;
  db: { host: string; port: number; nombre: string; usuario: string; clave: string };
  jwtSecret: string;
  redis: { host: string; port: number; clave?: string };
  hmacSecret: string;
  baseUrl: string;
  /** Peor precisión del GPS, en metros, con la que se acepta instalar o reubicar. */
  precisionMaxM: number;
  /** Antigüedad máxima de un escaneo hecho sin señal. La misma regla que inspection-service. */
  maxDiasOffline: number;
}

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const requerida = (k: string): string => {
    const v = env[k];
    if (!v) throw new Error(`Falta la variable de entorno ${k}`);
    return v;
  };
  const clave = (k: string): string => {
    const v = requerida(k);
    if (Buffer.byteLength(v, 'utf8') < 32) throw new Error(`${k} debe tener al menos 32 bytes`);
    return v;
  };
  const positivo = (k: string, porDefecto: number): number => {
    const n = Number(env[k] || porDefecto);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`${k} debe ser un número mayor que 0`);
    return n;
  };
  const baseUrl = env.TAG_BASE_URL || BASE_URL_POR_DEFECTO;
  if (!/^https?:\/\/[^/?#\s]+(\/[^?#\s]*)?$/.test(baseUrl)) {
    throw new Error('TAG_BASE_URL debe ser una URL http(s) sin parámetros');
  }

  return {
    port: Number(env.PORT ?? 3000),
    db: {
      host: env.DB_HOST ?? 'localhost',
      port: Number(env.DB_PORT ?? 5433),
      nombre: env.TAG_DB_NAME ?? 'tag_db',
      usuario: env.TAG_DB_USER ?? 'tag_user',
      clave: requerida('TAG_DB_PASSWORD'),
    },
    jwtSecret: clave('JWT_SECRET'),
    redis: {
      host: env.REDIS_HOST ?? 'localhost',
      port: Number(env.REDIS_PORT ?? 6380),
      clave: env.REDIS_PASSWORD || undefined,
    },
    hmacSecret: clave('TAG_HMAC_SECRET'),
    baseUrl,
    precisionMaxM: positivo('INSTALACION_PRECISION_MAX_M', PRECISION_POR_DEFECTO_M),
    maxDiasOffline: positivo('MAX_DIAS_OFFLINE', 7),
  };
}
