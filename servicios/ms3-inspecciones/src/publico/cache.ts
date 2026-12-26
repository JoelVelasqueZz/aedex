import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { CONFIG, Config } from '../config';

/**
 * Caché de lo que se ve sin sesión: cadenas JSON con vencimiento. Es prescindible: si Redis falla,
 * se calcula desde MongoDB. Las peticiones simultáneas de lo mismo comparten un solo cálculo.
 */
@Injectable()
export class CachePublica implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly registro = new Logger(CachePublica.name);
  private readonly enCurso = new Map<string, Promise<unknown>>();
  private avisado = false;

  constructor(@Inject(CONFIG) config: Config) {
    this.redis = new Redis({
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.clave,
      // Falla enseguida: nadie espera a Redis para ver la portada
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: 500,
      retryStrategy: (intentos) => Math.min(intentos * 200, 2000),
    });
    this.redis.on('error', () => undefined); // se avisa al fallar un uso
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }

  obtener<T>(clave: string, ttlS: number, calcular: () => Promise<T>): Promise<T> {
    const pendiente = this.enCurso.get(clave) as Promise<T> | undefined;
    if (pendiente) return pendiente;
    const nueva = this.leerOCalcular(clave, ttlS, calcular).finally(() => this.enCurso.delete(clave));
    this.enCurso.set(clave, nueva);
    return nueva;
  }

  private async leerOCalcular<T>(clave: string, ttlS: number, calcular: () => Promise<T>): Promise<T> {
    const guardado = await this.intentar(() => this.redis.get(clave));
    if (guardado) {
      try {
        return JSON.parse(guardado) as T;
      } catch {
        // Un valor dañado se vuelve a calcular y se sobrescribe
      }
    }
    const valor = await calcular();
    await this.intentar(() => this.redis.set(clave, JSON.stringify(valor), 'EX', ttlS));
    return valor;
  }

  private async intentar<R>(uso: () => Promise<R>): Promise<R | null> {
    try {
      const r = await uso();
      this.avisado = false;
      return r;
    } catch (e) {
      if (!this.avisado) this.registro.warn(`Redis no responde; se usa MongoDB (${(e as Error).message})`);
      this.avisado = true;
      return null;
    }
  }
}
