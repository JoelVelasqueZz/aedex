import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { CONFIG, Config } from '../config';

export const STREAM_TAGS = 'eventos:tags';
export const STREAM_ZONAS = 'eventos:zonas';

/**
 * Publica en Redis Streams después de confirmar la transacción. Si Redis
 * falla, se registra el error y la petición no falla (sin outbox por ahora).
 */
@Injectable()
export class EventosService implements OnModuleDestroy {
  private readonly log = new Logger(EventosService.name);
  private readonly redis: Redis;

  constructor(@Inject(CONFIG) config: Config) {
    this.redis = new Redis({
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.clave,
      maxRetriesPerRequest: 2,
    });
    this.redis.on('error', (e) => this.log.warn(`Redis: ${e.message}`));
  }

  /** Sin ubicación no hay evento: quien copia las trampas solo conoce las que están en el campo. */
  async objetoRegistrado(o: Record<string, any>): Promise<void> {
    if (!o.ubicacion) return;
    await this.publicar(STREAM_TAGS, {
      evento: 'tag.registered',
      objeto_id: o.id,
      nombre: o.nombre,
      zona_id: o.zona_id,
      tipo: o.tipo,
      estado: o.estado,
      ubicacion: JSON.stringify(o.ubicacion),
      timestamp: new Date(o.actualizado_en).toISOString(),
      ...(o.instalado_en && { instalada_en: new Date(o.instalado_en).toISOString() }),
      ...(o.lote && { lote: o.lote }),
    });
  }

  zonaActualizada(z: Record<string, any>): Promise<void> {
    return this.publicar(STREAM_ZONAS, {
      evento: 'zona.updated',
      zona_id: z.id,
      nombre: z.nombre,
      parroquia: z.parroquia,
      geom: JSON.stringify(z.geom),
      timestamp: new Date(z.actualizado_en).toISOString(),
      ...(z.lote && { lote: z.lote }),
    });
  }

  /** Aviso a quien copia las zonas: hay que quitar las de ese lote de demostración. */
  demoBorrado(lote: string): Promise<void> {
    return this.publicar(STREAM_ZONAS, { evento: 'demo.borrado', lote, timestamp: new Date().toISOString() });
  }

  private async publicar(stream: string, campos: Record<string, string>): Promise<void> {
    try {
      await this.redis.xadd(stream, 'MAXLEN', '~', '10000', '*', ...Object.entries(campos).flat());
    } catch (e) {
      this.log.error(`No se pudo publicar ${campos.evento} en ${stream}: ${(e as Error).message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }
}
