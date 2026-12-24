import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { hostname } from 'node:os';
import { setTimeout as esperar } from 'node:timers/promises';
import { CONFIG, Config } from '../config';
import { ESTADOS, Punto, TIPOS, Trampa, UUID } from '../dominio';
import { BaseDatos } from '../mongo/base-datos';
import { cambioDeLugar, lugarDe } from '../parroquias/carga';
import { aObjeto, crearRedis } from '../redis';
import { CoberturaService } from './cobertura.service';

export const STREAM_TAGS = 'eventos:tags';
export const STREAM_DLQ = 'eventos:tags:dlq';
export const GRUPO = 'inspection-service';
const MAX_ENTREGAS = 5;

type Entrada = [id: string, campos: string[] | null];

/**
 * Mantiene la colección `trampas` a partir de tag.registered. Cada evento se
 * confirma (XACK) solo después de guardarlo; si falla queda pendiente, se
 * reclama con XAUTOCLAIM y a la quinta entrega pasa a eventos:tags:dlq.
 */
@Injectable()
export class ConsumidorTags implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ConsumidorTags.name);
  private readonly redis: Redis; // dedicada: XREADGROUP BLOCK la ocupa
  private readonly consumidor = hostname();
  private detenido = false;
  private bucle: Promise<void> = Promise.resolve();

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIG) private readonly config: Config,
    private readonly cobertura: CoberturaService,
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
      // Desde 0: también las trampas registradas antes de que existiera el grupo
      await this.redis.xgroup('CREATE', STREAM_TAGS, GRUPO, '0', 'MKSTREAM');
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
          'GROUP', GRUPO, this.consumidor, 'COUNT', 10, 'BLOCK', bloqueo, 'STREAMS', STREAM_TAGS, '>',
        )) as [string, Entrada[]][] | null;
        for (const entrada of nuevas?.[0][1] ?? []) await this.procesar(entrada, 1);
      } catch (e) {
        if (this.detenido) return;
        this.log.error(`Error leyendo ${STREAM_TAGS}: ${(e as Error).message}`);
        await esperar(1000);
        if ((e as Error).message.includes('NOGROUP')) await this.crearGrupo().catch(() => undefined);
      }
    }
  }

  private async reclamar(): Promise<void> {
    const [, entradas] = (await this.redis.xautoclaim(
      STREAM_TAGS, GRUPO, this.consumidor, this.config.reintentoMs, '0-0', 'COUNT', 10,
    )) as [string, Entrada[]];
    for (const entrada of entradas) {
      const [detalle] = (await this.redis.xpending(STREAM_TAGS, GRUPO, entrada[0], entrada[0], 1)) as [
        string, string, number, number,
      ][];
      await this.procesar(entrada, detalle?.[3] ?? 1);
    }
  }

  private async procesar([id, campos]: Entrada, entregas: number): Promise<void> {
    try {
      if (campos) await this.guardar(aObjeto(campos));
    } catch (e) {
      const motivo = (e as Error).message;
      this.log.warn(`Evento ${id} (entrega ${entregas}): ${motivo}`);
      if (entregas < MAX_ENTREGAS) return; // queda pendiente
      await this.redis.xadd(STREAM_DLQ, 'MAXLEN', '~', '1000', '*', 'id_original', id, 'error', motivo, ...campos!);
    }
    await this.redis.xack(STREAM_TAGS, GRUPO, id);
  }

  private async guardar(evento: Record<string, string>): Promise<void> {
    if (evento.evento !== 'tag.registered') return;
    const { objeto_id, nombre, tipo, estado, zona_id } = evento;
    const actualizado_en = new Date(evento.timestamp);
    if (!UUID.test(objeto_id) || !TIPOS.includes(tipo) || !ESTADOS.includes(estado) || !zona_id) {
      throw new Error('tag.registered con campos inválidos');
    }
    if (Number.isNaN(actualizado_en.getTime())) throw new Error('tag.registered sin timestamp válido');
    const instalada_en = evento.instalada_en ? new Date(evento.instalada_en) : undefined;
    if (instalada_en && Number.isNaN(instalada_en.getTime())) throw new Error('tag.registered con instalada_en ilegible');
    const ubicacion = JSON.parse(evento.ubicacion) as Punto;
    const { poner, quitar } = cambioDeLugar(await lugarDe(this.bd.db, ubicacion));

    try {
      // El filtro impide que un evento atrasado pise al más nuevo
      const anterior = await this.bd.db.collection<Trampa>('trampas').findOneAndUpdate(
        { _id: objeto_id, actualizado_en: { $lte: actualizado_en } },
        {
          $set: {
            tipo, estado, zona_id, ubicacion, actualizado_en, ...poner,
            ...(nombre && { nombre }),
            ...(instalada_en && { instalada_en }),
            ...(evento.lote && { lote: evento.lote, simulado: true }),
          },
          ...quitar,
        },
        { upsert: true, returnDocument: 'before' },
      );
      this.cobertura.trampa({ _id: objeto_id, tipo, estado, zona_id }, anterior?.zona_id);
    } catch (e) {
      // Ya hay una versión más nueva: el upsert choca con su _id
      if ((e as { code?: number }).code !== 11000) throw e;
    }
  }
}
