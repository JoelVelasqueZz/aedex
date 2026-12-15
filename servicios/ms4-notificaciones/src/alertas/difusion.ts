import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ServerResponse } from 'node:http';
import Redis from 'ioredis';
import { CONFIG, Config } from '../config';
import { crearRedis } from '../redis';
import { AlertasService, CANAL_ALERTAS } from './alertas.service';
import { AlertaPublica } from './vista';

type Oyente = (a: AlertaPublica) => void;

/** Reparte por SSE lo que llega al canal Pub/Sub `alertas`. */
@Injectable()
export class Difusion implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(Difusion.name);
  private readonly redis: Redis; // en modo suscriptor no admite otros comandos
  private readonly oyentes = new Map<ServerResponse, Oyente>();

  constructor(
    private readonly alertas: AlertasService,
    @Inject(CONFIG) private readonly config: Config,
  ) {
    this.redis = crearRedis(config, 'difusion');
  }

  async onModuleInit(): Promise<void> {
    this.redis.on('message', (_canal, mensaje) => {
      const alerta = JSON.parse(mensaje) as AlertaPublica;
      for (const oyente of this.oyentes.values()) oyente(alerta);
    });
    await this.redis.subscribe(CANAL_ALERTAS);
    // Si se perdió la conexión pudo perderse algo: al reconectar, los clientes
    // vuelven con Last-Event-ID y reciben lo que faltó
    this.redis.on('ready', () => this.cerrarTodo());
  }

  async onModuleDestroy(): Promise<void> {
    this.cerrarTodo();
    await this.redis.quit().catch(() => undefined);
  }

  private cerrarTodo(): void {
    for (const res of this.oyentes.keys()) res.end();
    this.oyentes.clear();
  }

  /** `venceEn` es el `exp` del token: la conexión no dura más que la sesión. */
  async abrir(res: ServerResponse, ultimoId: string | undefined, venceEn: number | undefined): Promise<void> {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');

    const escribir = (a: AlertaPublica) => res.write(`id: ${a.id}\nevent: alerta\ndata: ${JSON.stringify(a)}\n\n`);
    // Mientras se repone lo perdido, lo nuevo espera para no desordenar
    let espera: AlertaPublica[] | null = [];
    this.oyentes.set(res, (a) => (espera ? espera.push(a) : escribir(a)));

    const latido = setInterval(() => res.write(': latido\n\n'), this.config.latidoMs);
    const caducidad = venceEn ? setTimeout(() => res.end(), Math.max(0, venceEn * 1000 - Date.now())) : undefined;
    res.on('close', () => {
      clearInterval(latido);
      clearTimeout(caducidad);
      this.oyentes.delete(res);
    });

    const repuestas = new Set<string>();
    try {
      for (const a of ultimoId ? await this.alertas.posteriores(ultimoId) : []) {
        repuestas.add(a.id);
        escribir(a);
      }
    } catch (e) {
      this.log.warn(`No se pudo reponer: ${(e as Error).message}`);
      return void res.end();
    }
    espera.filter((a) => !repuestas.has(a.id)).forEach(escribir);
    espera = null;
  }
}
