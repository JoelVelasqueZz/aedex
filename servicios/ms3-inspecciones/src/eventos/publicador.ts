import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { ChangeStream } from 'mongodb';
import { setTimeout as esperar } from 'node:timers/promises';
import { CONFIG, Config } from '../config';
import { Inspeccion } from '../dominio';
import { BaseDatos } from '../mongo/base-datos';
import { crearRedis } from '../redis';

export const STREAM_INSPECCIONES = 'eventos:inspecciones';

/**
 * Publica inspection.created. La colección hace de outbox: cada documento nace
 * con `sincronizado: false` y pasa a true cuando su evento está en el stream.
 * Lo dispara el change stream; un barrido periódico (índice parcial) recoge lo
 * que haya quedado si Redis o el servicio estaban caídos. La entrega es al
 * menos una vez: los consumidores deduplican por inspeccion_id.
 */
@Injectable()
export class PublicadorInspecciones implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(PublicadorInspecciones.name);
  private readonly redis: Redis;
  private cambios?: ChangeStream<Inspeccion>;
  private cola: Promise<void> = Promise.resolve();
  private bucle: Promise<void> = Promise.resolve();
  private barrido?: NodeJS.Timeout;
  private detenido = false;

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIG) private readonly config: Config,
  ) {
    this.redis = crearRedis(config, 'publicador');
  }

  private get inspecciones() {
    return this.bd.db.collection<Inspeccion>('inspecciones');
  }

  async onModuleInit(): Promise<void> {
    await this.abrir();
    this.bucle = this.escuchar();
    await this.barrer();
    this.barrido = setInterval(() => void this.barrer(), this.config.outboxMs);
  }

  async onModuleDestroy(): Promise<void> {
    this.detenido = true;
    clearInterval(this.barrido);
    await this.cambios?.close();
    await this.bucle;
    await this.cola;
    await this.redis.quit().catch(() => undefined);
  }

  /** Abre el change stream ya, para no perder inserciones posteriores al arranque. */
  private async abrir(): Promise<void> {
    this.cambios = this.inspecciones.watch([{ $match: { operationType: 'insert' } }]);
    const primero = await this.cambios.tryNext();
    if (primero?.operationType === 'insert') this.encolar(primero.documentKey._id);
  }

  private async escuchar(): Promise<void> {
    while (!this.detenido) {
      try {
        const cambio = await this.cambios!.next();
        if (cambio.operationType === 'insert') this.encolar(cambio.documentKey._id);
      } catch (e) {
        if (this.detenido) return;
        this.log.warn(`Change stream: ${(e as Error).message}`);
        await esperar(1000);
        await this.cambios?.close().catch(() => undefined);
        await this.abrir().catch(() => undefined);
      }
    }
  }

  private async barrer(): Promise<void> {
    try {
      const pendientes = await this.inspecciones
        .find({ sincronizado: false }, { projection: { _id: 1 } })
        .sort({ timestamp: 1 })
        .limit(100)
        .toArray();
      for (const { _id } of pendientes) this.encolar(_id);
    } catch (e) {
      this.log.warn(`Barrido de pendientes: ${(e as Error).message}`);
    }
  }

  /** En serie, para que el change stream y el barrido no publiquen lo mismo dos veces. */
  private encolar(id: string): void {
    this.cola = this.cola
      .then(() => this.publicar(id))
      .catch((e) => this.log.error(`No se publicó la inspección ${id}: ${(e as Error).message}`));
  }

  private async publicar(id: string): Promise<void> {
    const i = await this.inspecciones.findOne({ _id: id, sincronizado: false });
    if (!i) return;
    const campos = {
      evento: 'inspection.created',
      inspeccion_id: i._id,
      objeto_id: i.objeto_id,
      zona_id: i.zona_id,
      tipo: i.tipo,
      huevos: String(i.formulario.huevos),
      timestamp: i.timestamp.toISOString(),
      ...(i.lote && { lote: i.lote }),
    };
    await this.redis.xadd(STREAM_INSPECCIONES, 'MAXLEN', '~', '10000', '*', ...Object.entries(campos).flat());
    await this.inspecciones.updateOne({ _id: id }, { $set: { sincronizado: true } });
  }
}
