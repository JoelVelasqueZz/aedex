import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { CONFIG, Config } from '../config';
import { Derivado, semanaPedida } from '../derivado';
import { Reporte } from '../dominio';
import { BaseDatos } from '../mongo/base-datos';
import { Semana, restar, semanaDe } from '../semana';

const TTL = 365 * 86_400;
/** Las semanas que puede alcanzar el TTL. */
const SEMANAS_GUARDADAS = 53;
const VENTANA = 4;
/** Los anulados por su autor no cuentan como participación. */
const VIGENTE = { 'revision.estado': { $ne: 'ANULADO' as const } };

const clave = (semana: Semana) => `activos:ciudadanos:${semana.id}`;
const union = (semana: Semana) => `activos:ciudadanos:union:${semana.id}`;

interface Conteo {
  unicos: number;
  anterior: number;
  ventana: number;
}

/**
 * Ciudadanos distintos que reportan, en un HyperLogLog por semana
 * ({@code activos:ciudadanos:{semana}}). El id entra pasado por HMAC: en Redis no queda ningún
 * identificador. Sin PARTICIPACION_HMAC_SECRET no se usa Redis y se cuenta en MongoDB.
 */
@Injectable()
export class ParticipacionService extends Derivado {
  private readonly secreto?: string;

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIG) config: Config,
  ) {
    super(config, 'participacion');
    this.secreto = config.participacionSecreto;
    if (!this.secreto) {
      new Logger(ParticipacionService.name).warn('Sin PARTICIPACION_HMAC_SECRET: la participación se cuenta en MongoDB');
    }
  }

  private get reportes() {
    return this.bd.db.collection<Reporte>('reportes_ciudadanos');
  }

  private huella(usuarioId: string): string {
    return createHmac('sha256', this.secreto!).update(usuarioId).digest('hex');
  }

  /** Tras guardar un reporte. */
  reporte(usuarioId: string, creado: Date): void {
    if (!this.secreto) return;
    const semana = semanaDe(creado);
    this.anotar(async () => {
      if (!(await this.siExiste(clave(semana), 'PFADD', this.huella(usuarioId)))) await this.cargar(semana);
    });
  }

  /** Tras borrar un reporte: un HyperLogLog no quita elementos, así que la semana se rehace. */
  borrado(creado: Date): void {
    if (!this.secreto) return;
    this.anotar(() => this.cargar(semanaDe(creado)));
  }

  override reconstruir(): Promise<{ reconstruido: true }> {
    if (!this.secreto) {
      throw new ServiceUnavailableException('Falta PARTICIPACION_HMAC_SECRET: no hay nada que reconstruir en Redis');
    }
    return super.reconstruir();
  }

  async consultar(texto?: string) {
    const semana = semanaPedida(texto);
    const { valor, con } = this.secreto
      ? await this.consultarCon(
          () => this.desdeRedis(semana),
          () => this.desdeMongo(semana),
        )
      : { valor: await this.desdeMongo(semana), con: 'mongodb' as const };
    return {
      semana: semana.id,
      calculado_con: con,
      aproximado: con === 'redis',
      unicos: valor.unicos,
      semana_anterior: { semana: restar(semana, 1).id, unicos: valor.anterior },
      ultimas_4_semanas: valor.ventana,
      origen: await this.origen(semana),
    };
  }

  /** De los reportes que entran en las cifras (las 4 semanas). */
  private async origen(semana: Semana): Promise<'SIMULADO' | 'CAMPO' | 'MIXTO' | null> {
    const valores = await this.reportes.distinct('simulado', {
      creado_en: { $gte: restar(semana, VENTANA - 1).desde, $lt: semana.hasta },
      ...VIGENTE,
    });
    if (!valores.length) return null;
    return valores.length > 1 ? 'MIXTO' : valores[0] ? 'SIMULADO' : 'CAMPO';
  }

  private usuarios({ desde, hasta }: Semana): Promise<string[]> {
    return this.reportes.distinct('usuario_id', { creado_en: { $gte: desde, $lt: hasta }, ...VIGENTE });
  }

  private async cargar(semana: Semana): Promise<void> {
    const huellas = (await this.usuarios(semana)).map((u) => this.huella(u));
    await this.reemplazar(clave(semana), 'pfadd', huellas, TTL);
  }

  /** Todas las semanas, también las vacías: así se quitan las que perdieron todos sus reportes. */
  protected async reconstruirTodo(): Promise<void> {
    if (!this.secreto) return;
    const actual = semanaDe(new Date());
    for (let i = 0; i < SEMANAS_GUARDADAS; i++) await this.cargar(restar(actual, i));
  }

  private async desdeRedis(semana: Semana): Promise<Conteo> {
    const semanas = Array.from({ length: VENTANA }, (_, i) => restar(semana, i));
    for (const s of semanas) if (!(await this.redis.exists(clave(s)))) await this.cargar(s);
    const destino = union(semana);
    const resultado = await this.redis
      .multi()
      .del(destino)
      .pfmerge(destino, ...semanas.map(clave))
      .expire(destino, 60)
      .pfcount(destino)
      .exec();
    const fallido = resultado?.find(([error]) => error);
    if (!resultado || fallido) throw fallido?.[0] ?? new Error('transacción descartada');
    return {
      unicos: await this.redis.pfcount(clave(semana)),
      anterior: await this.redis.pfcount(clave(semanas[1])),
      ventana: resultado[3][1] as number,
    };
  }

  private async desdeMongo(semana: Semana): Promise<Conteo> {
    const [unicos, anterior, ventana] = await Promise.all([
      this.usuarios(semana),
      this.usuarios(restar(semana, 1)),
      this.usuarios({ ...semana, desde: restar(semana, VENTANA - 1).desde }),
    ]);
    return { unicos: unicos.length, anterior: anterior.length, ventana: ventana.length };
  }
}
