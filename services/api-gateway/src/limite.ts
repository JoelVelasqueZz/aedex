import { Logger } from '@nestjs/common';
import { Options, Store } from 'express-rate-limit';
import Redis from 'ioredis';
import { setTimeout as esperar } from 'node:timers/promises';
import { Config } from './config';

/** INCR con caducidad, en un solo paso. Devuelve [peticiones, ms que faltan]. */
const CONTAR = `local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {n, redis.call('PTTL', KEYS[1])}`;

const log = new Logger('Limite');

/**
 * Conexión que falla enseguida cuando Redis no está (sin cola de espera), para
 * que el gateway no se quede colgado; ioredis reconecta solo.
 */
export async function crearRedis(config: Config): Promise<Redis> {
  const redis = new Redis({
    host: config.redis.host,
    port: config.redis.port,
    password: config.redis.clave,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    commandTimeout: 500,
    retryStrategy: (intentos) => Math.min(intentos * 200, 2000),
  });
  redis.on('error', () => undefined); // la caída se avisa una sola vez, al contar
  const lista = new Promise<void>((ok) => redis.once('ready', () => ok()));
  await Promise.race([lista, esperar(1000, undefined, { ref: false })]);
  return redis;
}

/** Si Redis no responde se deja pasar (fail-open) y se registra una vez por caída. */
export class Contador {
  private caido = false;

  constructor(private readonly redis: Redis) {}

  async contar(clave: string, ventanaMs: number): Promise<[number, number]> {
    try {
      const resultado = (await this.redis.eval(CONTAR, 1, clave, ventanaMs)) as [number, number];
      if (this.caido) log.log('Redis de vuelta: límite de peticiones restablecido');
      this.caido = false;
      return resultado;
    } catch (e) {
      if (!this.caido) log.warn(`Redis no responde: límite de peticiones desactivado (${(e as Error).message})`);
      this.caido = true;
      return [1, ventanaMs];
    }
  }

  async borrar(clave: string): Promise<void> {
    await this.redis.del(clave).catch(() => undefined);
  }
}

/** Almacén de express-rate-limit sobre Redis, con claves ratelimit:{nombre}:{ip}. */
export class AlmacenRedis implements Store {
  readonly prefix: string;
  private ventanaMs = 60_000;

  constructor(
    private readonly contador: Contador,
    nombre: string,
  ) {
    this.prefix = `ratelimit:${nombre}:`;
  }

  init(opciones: Options): void {
    this.ventanaMs = opciones.windowMs;
  }

  async increment(ip: string) {
    const [totalHits, faltan] = await this.contador.contar(this.prefix + ip, this.ventanaMs);
    return { totalHits, resetTime: new Date(Date.now() + faltan) };
  }

  async decrement(): Promise<void> {
    // no se usa: cuentan todas las peticiones
  }

  async resetKey(ip: string): Promise<void> {
    await this.contador.borrar(this.prefix + ip);
  }
}
