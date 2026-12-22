import { Logger } from '@nestjs/common';
import Redis from 'ioredis';

/** Lo que dice el token sobre a quién y cuándo se emitió. */
export interface Emision {
  sub?: string;
  iat?: number;
  /** Milisegundos; `iat` solo tiene segundos. Los tokens antiguos no lo llevan. */
  emitido_ms?: number;
}

const log = new Logger('Corte');

/**
 * Corte de sesiones: auth-service anota `auth:corte:{id}` (ms) al desactivar a alguien o cambiarle
 * el rol. Si Redis no responde se deja pasar (el token vence solo) y se avisa una vez por caída.
 */
export class Cortes {
  private caido = false;

  constructor(private readonly redis: Redis) {}

  async cortado({ sub, iat = 0, emitido_ms }: Emision): Promise<boolean> {
    if (!sub) return false;
    try {
      const corte = await this.redis.get(`auth:corte:${sub}`);
      if (this.caido) log.log('Redis de vuelta: corte de sesiones restablecido');
      this.caido = false;
      return corte !== null && (emitido_ms ?? iat * 1000) <= Number(corte);
    } catch (e) {
      if (!this.caido) log.warn(`Redis no responde: corte de sesiones desactivado (${(e as Error).message})`);
      this.caido = true;
      return false;
    }
  }
}
