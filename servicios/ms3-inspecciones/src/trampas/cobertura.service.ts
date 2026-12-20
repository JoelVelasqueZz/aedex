import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, Config } from '../config';
import { Derivado, SEMANAS_CONSULTABLES, semanaPedida } from '../derivado';
import { Inspeccion, Trampa } from '../dominio';
import { BaseDatos } from '../mongo/base-datos';
import { Semana, restar, semanaDe } from '../semana';

const TTL_VISITADAS = 35 * 86_400;

const activas = (zona: string) => `activas:${zona}`;
const visitadas = (zona: string, semana: Semana) => `visitadas:${zona}:${semana.id}`;

interface Cifras {
  activas: number;
  visitadas: number;
  pendientes: number;
  porcentaje: number | null;
}

/** Sin ovitrampas activas no hay porcentaje: no es un 0 %. */
const cifras = (total: number, pendientes: number): Cifras => ({
  activas: total,
  visitadas: total - pendientes,
  pendientes,
  porcentaje: total ? Math.round(((total - pendientes) / total) * 1000) / 10 : null,
});

/**
 * Cobertura semanal de ovitrampas en sets: {@code activas:{zona}} y
 * {@code visitadas:{zona}:{semana}}. La fuente son `trampas` e `inspecciones`.
 */
@Injectable()
export class CoberturaService extends Derivado {
  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIG) config: Config,
  ) {
    super(config, 'cobertura');
  }

  private get trampas() {
    return this.bd.db.collection<Trampa>('trampas');
  }

  private get inspecciones() {
    return this.bd.db.collection<Inspeccion>('inspecciones');
  }

  /** Tras guardar una inspección. */
  visita({ tipo, zona_id, objeto_id, timestamp }: Inspeccion): void {
    if (tipo !== 'OVITRAMPA') return;
    const semana = semanaDe(timestamp);
    if (semana.desde < restar(semanaDe(new Date()), SEMANAS_CONSULTABLES - 1).desde) return;
    this.anotar(async () => {
      if (!(await this.siExiste(visitadas(zona_id, semana), 'SADD', objeto_id))) await this.cargarVisitadas(zona_id, semana);
    });
  }

  /** Tras aplicar tag.registered; `zonaAnterior` es la que tenía antes. */
  trampa({ _id, tipo, estado, zona_id }: Pick<Trampa, '_id' | 'tipo' | 'estado' | 'zona_id'>, zonaAnterior?: string): void {
    this.anotar(async () => {
      if (zonaAnterior && zonaAnterior !== zona_id) await this.redis.srem(activas(zonaAnterior), _id);
      if (tipo !== 'OVITRAMPA' || estado !== 'ACTIVO') return void (await this.redis.srem(activas(zona_id), _id));
      if (!(await this.siExiste(activas(zona_id), 'SADD', _id))) await this.cargarActivas(zona_id);
    });
  }

  async consultar(texto?: string) {
    const semana = semanaPedida(texto);
    const { valor, con } = await this.consultarCon(
      () => this.desdeRedis(semana),
      () => this.desdeMongo(semana),
    );
    const zonas = valor.filter((z) => z.activas > 0);
    const suma = (campo: 'activas' | 'pendientes') => zonas.reduce((a, z) => a + z[campo], 0);
    return { semana: semana.id, calculado_con: con, total: cifras(suma('activas'), suma('pendientes')), zonas };
  }

  /** Zonas que tienen o tuvieron ovitrampas. */
  private async zonas(): Promise<string[]> {
    return (await this.trampas.distinct('zona_id', { tipo: 'OVITRAMPA' })).sort();
  }

  private async idsActivas(zona_id: string): Promise<string[]> {
    const lista = await this.trampas
      .find({ zona_id, tipo: 'OVITRAMPA', estado: 'ACTIVO' }, { projection: { _id: 1 } })
      .toArray();
    return lista.map((t) => t._id);
  }

  private idsVisitadas(zona_id: string, { desde, hasta }: Semana): Promise<string[]> {
    return this.inspecciones.distinct('objeto_id', { zona_id, tipo: 'OVITRAMPA', timestamp: { $gte: desde, $lt: hasta } });
  }

  private async cargarActivas(zona: string): Promise<void> {
    await this.reemplazar(activas(zona), 'sadd', await this.idsActivas(zona));
  }

  private async cargarVisitadas(zona: string, semana: Semana): Promise<void> {
    await this.reemplazar(visitadas(zona, semana), 'sadd', await this.idsVisitadas(zona, semana), TTL_VISITADAS);
  }

  protected async reconstruirTodo(): Promise<void> {
    const actual = semanaDe(new Date());
    for (const zona of await this.zonas()) {
      await this.cargarActivas(zona);
      for (let i = 0; i < SEMANAS_CONSULTABLES; i++) await this.cargarVisitadas(zona, restar(actual, i));
    }
  }

  private async desdeRedis(semana: Semana) {
    const salida: ({ zona_id: string } & Cifras)[] = [];
    for (const zona of await this.zonas()) {
      if (!(await this.redis.exists(activas(zona)))) await this.cargarActivas(zona);
      if (!(await this.redis.exists(visitadas(zona, semana)))) await this.cargarVisitadas(zona, semana);
      const total = await this.redis.scard(activas(zona));
      const sinVisitar = await this.redis.sdiff(activas(zona), visitadas(zona, semana));
      salida.push({ zona_id: zona, ...cifras(total, sinVisitar.length) });
    }
    return salida;
  }

  private async desdeMongo(semana: Semana) {
    const salida: ({ zona_id: string } & Cifras)[] = [];
    for (const zona of await this.zonas()) {
      const hechas = new Set(await this.idsVisitadas(zona, semana));
      const ids = await this.idsActivas(zona);
      salida.push({ zona_id: zona, ...cifras(ids.length, ids.filter((id) => !hechas.has(id)).length) });
    }
    return salida;
  }
}
