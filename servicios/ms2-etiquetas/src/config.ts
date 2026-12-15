export const CONFIG = Symbol('CONFIG');

/** Corta para que la URL grabada en el NFC no pase de 100 caracteres. */
export const BASE_URL_POR_DEFECTO = 'https://vt.ec/t';

export interface Config {
  port: number;
  db: { host: string; port: number; nombre: string; usuario: string; clave: string };
  jwtSecret: string;
  redis: { host: string; port: number; clave?: string };
  hmacSecret: string;
  baseUrl: string;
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
  };
}
