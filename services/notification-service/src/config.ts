export const CONFIG = Symbol('CONFIG');

export interface Config {
  port: number;
  mongo: { uri: string; base: string };
  redis: { host: string; port: number; clave?: string };
  jwtSecret: string;
  /** Huevos desde los que la severidad de una ovitrampa es MEDIA y ALTA. */
  umbrales: { media: number; alta: number };
  /** Ovitrampas distintas con huevos en 7 días para declarar la zona reincidente. */
  reincidenciaMinimo: number;
  /** Cada cuánto se reintentan los eventos pendientes. */
  reintentoMs: number;
  /** Cada cuánto se escribe un comentario en el SSE para que no se cierre. */
  latidoMs: number;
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
  const jwtSecret = requerida('JWT_SECRET');
  if (Buffer.byteLength(jwtSecret, 'utf8') < 32) throw new Error('JWT_SECRET debe tener al menos 32 bytes');
  const umbrales = { media: numero('ALERTA_UMBRAL_MEDIA', 20), alta: numero('ALERTA_UMBRAL_ALTA', 50) };
  if (umbrales.media >= umbrales.alta) throw new Error('ALERTA_UMBRAL_MEDIA debe ser menor que ALERTA_UMBRAL_ALTA');

  return {
    port: numero('PORT', 3000),
    mongo: { uri: requerida('NOTIFICATION_MONGO_URI'), base: env.NOTIFICATION_DB_NAME || 'notification_db' },
    redis: {
      host: env.REDIS_HOST || 'localhost',
      port: numero('REDIS_PORT', 6380),
      clave: env.REDIS_PASSWORD || undefined,
    },
    jwtSecret,
    umbrales,
    reincidenciaMinimo: numero('ALERTA_REINCIDENCIA_MINIMO', 3),
    reintentoMs: numero('REINTENTO_MS', 30_000),
    latidoMs: numero('SSE_LATIDO_MS', 25_000),
  };
}
