import { Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { Config } from './config';

export function crearRedis(config: Config, nombre: string): Redis {
  const redis = new Redis({
    host: config.redis.host,
    port: config.redis.port,
    password: config.redis.clave,
    maxRetriesPerRequest: 2,
  });
  const log = new Logger(`Redis:${nombre}`);
  redis.on('error', (e) => log.warn(e.message));
  return redis;
}

/** ['a','1','b','2'] -> { a: '1', b: '2' }, el formato de los campos de un stream. */
export function aObjeto(campos: string[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (let i = 0; i + 1 < campos.length; i += 2) o[campos[i]] = campos[i + 1];
  return o;
}
