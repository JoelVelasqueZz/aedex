import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { hostname } from 'node:os';
import { setTimeout as esperar } from 'node:timers/promises';
import { CONFIG, Config } from '../config';
import { aObjeto, crearRedis } from '../redis';
import { AlertasService } from './alertas.service';
import { leerEvento } from './reglas';

export const STREAM = 'eventos:inspecciones';
export const STREAM_DLQ = 'eventos:inspecciones:dlq:notification';
export const GRUPO = 'notification-service';
const MAX_ENTREGAS = 5;

type Entrada = [id: string, campos: string[] | null];

/**
 * Consume inspection.created y demo.borrado (quita los datos de demostración de un lote). Cada evento se confirma (XACK) solo después de
 * aplicar las reglas; si falla queda pendiente, se reclama con XAUTOCLAIM y a la
 * quinta entrega pasa a la cola de errores.
 */
@Injectable()
export class ConsumidorInspecciones implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ConsumidorInspecciones.name);
  private readonly redis: Redis; // dedicada: XREADGROUP BLOCK la ocupa
  private readonly consumidor = hostname();
  private detenido = false;
  private bucle: Promise<void> = Promise.resolve();

  constructor(
    private readonly alertas: AlertasService,
    @Inject(CONFIG) private readonly config: Config,
  ) {
    this.redis = crearRedis(config, 'consumidor');
  }

  async onModuleInit(): Promise<void> {
    await this.crearGrupo();
    this.bucle = this.consumir();
  }

  async onModuleDestroy(): Promise<void> {
    this.detenido = true;
    this.redis.disconnect(); // interrumpe el BLOCK en curso
    await this.bucle;
  }

  private async crearGrupo(): Promise<void> {
    try {
      // Desde 0: también las inspecciones anteriores a la primera vez que arranca
      await this.redis.xgroup('CREATE', STREAM, GRUPO, '0', 'MKSTREAM');
    } catch (e) {
      if (!(e as Error).message.includes('BUSYGROUP')) throw e;
    }
  }

  private async consumir(): Promise<void> {
    const bloqueo = Math.min(this.config.reintentoMs, 5000);
    while (!this.detenido) {
      try {
        await this.reclamar();
        const nuevas = (await this.redis.xreadgroup(
          'GROUP', GRUPO, this.consumidor, 'COUNT', 10, 'BLOCK', bloqueo, 'STREAMS', STREAM, '>',
        )) as [string, Entrada[]][] | null;
        for (const entrada of nuevas?.[0][1] ?? []) await this.procesar(entrada, 1);
      } catch (e) {
        if (this.detenido) return;
        this.log.error(`Error leyendo ${STREAM}: ${(e as Error).message}`);
        await esperar(1000);
        if ((e as Error).message.includes('NOGROUP')) await this.crearGrupo().catch(() => undefined);
      }
    }
  }

  private async reclamar(): Promise<void> {
    const [, entradas] = (await this.redis.xautoclaim(
      STREAM, GRUPO, this.consumidor, this.config.reintentoMs, '0-0', 'COUNT', 10,
    )) as [string, Entrada[]];
    for (const entrada of entradas) {
      const [detalle] = (await this.redis.xpending(STREAM, GRUPO, entrada[0], entrada[0], 1)) as [
        string, string, number, number,
      ][];
      await this.procesar(entrada, detalle?.[3] ?? 1);
    }
  }

  private async procesar([id, campos]: Entrada, entregas: number): Promise<void> {
    try {
      const evento = campos && aObjeto(campos);
      // Sin lote no se borra nada: un filtro vacío alcanzaría datos reales
      if (evento?.evento === 'demo.borrado' && evento.lote) await this.alertas.borrarLote(evento.lote);
      const inspeccion = evento && leerEvento(evento);
      if (inspeccion) await this.alertas.procesar(inspeccion);
    } catch (e) {
      const motivo = (e as Error).message;
      this.log.warn(`Evento ${id} (entrega ${entregas}): ${motivo}`);
      if (entregas < MAX_ENTREGAS) return; // queda pendiente
      await this.redis.xadd(STREAM_DLQ, 'MAXLEN', '~', '1000', '*', 'id_original', id, 'error', motivo, ...campos!);
    }
    await this.redis.xack(STREAM, GRUPO, id);
  }
}
