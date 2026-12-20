import { BadRequestException, Logger, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import Redis from 'ioredis';
import { Config } from './config';
import { Semana, leerSemana, restar, semanaDe } from './semana';

/** Semana actual y las 4 anteriores. */
export const SEMANAS_CONSULTABLES = 5;

/** La semana pedida (por defecto, la actual); 400 si no existe o queda fuera del rango. */
export function semanaPedida(texto: string | undefined, ahora = new Date()): Semana {
  const actual = semanaDe(ahora);
  if (!texto) return actual;
  const pedida = leerSemana(texto);
  if (!pedida || pedida.desde > actual.desde || pedida.desde < restar(actual, SEMANAS_CONSULTABLES - 1).desde) {
    throw new BadRequestException(`semana debe ser AAAA-SS: la actual o una de las ${SEMANAS_CONSULTABLES - 1} anteriores`);
  }
  return pedida;
}

export type Origen = 'redis' | 'mongodb';

/** Solo actúa sobre una clave que ya existe, para no crear una estructura a medias. ARGV: comando y miembro. */
const SI_EXISTE = `if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
redis.call(ARGV[1], KEYS[1], ARGV[2])
return 1`;

/**
 * Base de las estructuras de Redis derivadas de MongoDB. Redis puede perderse o quedarse atrás:
 * - Falla enseguida si no responde, sin cola de espera; nada espera a una actualización.
 * - Tras cualquier fallo, al arrancar y al reconectar, las claves dejan de ser fiables y se rehacen
 *   enteras desde MongoDB; mientras tanto se responde desde MongoDB.
 * - Todo va en serie (se asume una sola instancia del servicio).
 */
export abstract class Derivado implements OnModuleDestroy {
  protected readonly redis: Redis;
  private readonly registro: Logger;
  private cola: Promise<unknown> = Promise.resolve();
  private fiable = false;
  private cortes = 0;
  private detenido = false;
  private avisado = false;

  constructor(config: Config, nombre: string) {
    this.registro = new Logger(`Derivado:${nombre}`);
    this.redis = new Redis({
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.clave,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: 1000,
      retryStrategy: (intentos) => Math.min(intentos * 200, 2000),
    });
    this.redis.on('error', () => undefined); // se avisa al fallar un uso
    this.redis.on('ready', () => void this.enCola(() => this.asegurar()));
    this.redis.on('close', () => this.invalidar());
  }

  /** Rehace todas las claves desde MongoDB. */
  protected abstract reconstruirTodo(): Promise<void>;

  async onModuleDestroy(): Promise<void> {
    this.detenido = true;
    await this.cola.catch(() => undefined);
    this.redis.disconnect();
  }

  protected enCola<T>(trabajo: () => Promise<T>): Promise<T> {
    const resultado = this.cola.then(trabajo);
    this.cola = resultado.catch(() => undefined);
    return resultado;
  }

  private invalidar(): void {
    this.fiable = false;
    this.cortes++;
  }

  private fallo(e: unknown): void {
    this.invalidar();
    if (!this.avisado) this.registro.warn(`Redis no responde; se usa MongoDB (${(e as Error).message})`);
    this.avisado = true;
  }

  /** true si las claves se pueden usar; si hace falta, las rehace antes. Solo dentro de la cola. */
  private async asegurar(): Promise<boolean> {
    if (this.fiable) return true;
    if (this.detenido || this.redis.status !== 'ready') return false;
    const antes = this.cortes;
    try {
      await this.reconstruirTodo();
    } catch (e) {
      this.fallo(e);
      return false;
    }
    if (antes !== this.cortes) return false;
    this.avisado = false;
    return (this.fiable = true);
  }

  /** Actualización posterior a una escritura en MongoDB: no se espera y nunca falla. */
  protected anotar(trabajo: () => Promise<unknown>): void {
    void this.enCola(async () => {
      // Rehacer todo ya incluye esta escritura
      if (!this.fiable) return void (await this.asegurar());
      await trabajo();
    }).catch((e) => this.fallo(e));
  }

  protected consultarCon<T>(deRedis: () => Promise<T>, deMongo: () => Promise<T>): Promise<{ valor: T; con: Origen }> {
    return this.enCola(async () => {
      if (await this.asegurar()) {
        try {
          return { valor: await deRedis(), con: 'redis' as const };
        } catch (e) {
          this.fallo(e);
        }
      }
      return { valor: await deMongo(), con: 'mongodb' as const };
    });
  }

  /** Reconstrucción pedida por un ADMIN. */
  async reconstruir(): Promise<{ reconstruido: true }> {
    const hecho = await this.enCola(() => {
      this.fiable = false;
      return this.asegurar();
    });
    if (!hecho) throw new ServiceUnavailableException('No se pudo reconstruir: Redis no responde');
    return { reconstruido: true };
  }

  protected async siExiste(clave: string, comando: 'SADD' | 'PFADD', miembro: string): Promise<boolean> {
    return (await this.redis.eval(SI_EXISTE, 1, clave, comando, miembro)) === 1;
  }

  /** Reemplaza la clave entera en una transacción. Sin miembros, la clave queda borrada. */
  protected async reemplazar(clave: string, comando: 'sadd' | 'pfadd', miembros: string[], ttl?: number): Promise<void> {
    const tx = this.redis.multi().del(clave);
    for (let i = 0; i < miembros.length; i += 1000) tx[comando](clave, ...miembros.slice(i, i + 1000));
    if (ttl && miembros.length) tx.expire(clave, ttl);
    const fallido = (await tx.exec())?.find(([error]) => error);
    if (fallido) throw fallido[0]!;
  }
}
