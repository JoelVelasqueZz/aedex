/** Qué responde el pronóstico hoy: qué semanas ya pasaron, cuál importa y si sigue vigente. Solo cálculo. */
import { semanaEpi } from '../../../core/semana';
import { Errores, Observado, Previsto, Tendencia } from './tipos';

const DIA = 86_400_000;
export type Momento = 'pasada' | 'actual' | 'futura';
export interface SemanaPrevista extends Previsto {
  momento: Momento;
  /** «20 al 26 de diciembre». */
  dias: string;
}

export interface Vigencia {
  semanas: SemanaPrevista[];
  /** La semana en curso; si no está, la próxima. Vencido: la última que se estimó. */
  foco: SemanaPrevista;
  vencido: boolean;
  /** Semanas enteras sin pronóstico, contando la de hoy. */
  semanasSin: number;
  /** Semanas que quedan, contando la de hoy. */
  quedan: number;
  /** Último día que cubre y el siguiente, desde el que ya no vale. */
  hasta: string;
  desde: string;
}

/** Desde esta distancia a la última semana confirmada, el estudio (docs/fase5) da la estimación por menos segura. */
export const HORIZONTE_MENOS_SEGURO = 8;
export const menosSegura = (s: Previsto) => s.horizonte >= HORIZONTE_MENOS_SEGURO;

/** Las que se resumen: las que quedan, cuatro como mucho (cerca del final son 3, 2 o 1). Vencido: las últimas. */
export function proximas(v: Vigencia): SemanaPrevista[] {
  const quedan = v.semanas.filter((s) => s.momento !== 'pasada');
  return quedan.length ? quedan.slice(0, 4) : v.semanas.slice(-4);
}

const local = (fecha: string) => new Date(`${fecha}T12:00:00Z`);
const partes = (d: Date) => ({ dia: d.getUTCDate(), mes: new Intl.DateTimeFormat('es-EC', { month: 'long', timeZone: 'UTC' }).format(d) });

/** Los siete días de una semana que empieza en `fecha`, en palabras. */
export function diasDeLaSemana(fecha: string): string {
  const [a, b] = [partes(local(fecha)), partes(new Date(local(fecha).getTime() + 6 * DIA))];
  return a.mes === b.mes ? `${a.dia} al ${b.dia} de ${b.mes}` : `${a.dia} de ${a.mes} al ${b.dia} de ${b.mes}`;
}

/** De la primera semana a la última, en palabras: «18 de octubre al 14 de noviembre». */
export function diasEntre(primera: string, ultima: string): string {
  const [a, b] = [partes(local(primera)), partes(new Date(local(ultima).getTime() + 6 * DIA))];
  return `${a.dia}${a.mes === b.mes ? '' : ` de ${a.mes}`} al ${b.dia} de ${b.mes}`;
}

/** Domingo de la semana en curso, en hora de Ecuador. */
export const domingoDeHoy = (hoy: Date) => semanaEpi(hoy).inicio.toISOString().slice(0, 10);

export function vigencia(pronostico: Previsto[], hoy: Date): Vigencia | null {
  if (!pronostico.length) return null;
  const actual = domingoDeHoy(hoy);
  const semanas = [...pronostico]
    .sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio))
    .map((s): SemanaPrevista => ({
      ...s,
      momento: s.fechaInicio < actual ? 'pasada' : s.fechaInicio === actual ? 'actual' : 'futura',
      dias: diasDeLaSemana(s.fechaInicio),
    }));
  const ultima = semanas.at(-1)!;
  const quedan = semanas.filter((s) => s.momento !== 'pasada').length;
  const fin = partes(new Date(local(ultima.fechaInicio).getTime() + 6 * DIA));
  const despues = partes(new Date(local(ultima.fechaInicio).getTime() + 7 * DIA));
  return {
    semanas,
    foco: semanas.find((s) => s.momento !== 'pasada') ?? ultima,
    vencido: !quedan,
    semanasSin: quedan ? 0 : Math.round((Date.parse(actual) - Date.parse(ultima.fechaInicio)) / (7 * DIA)),
    quedan,
    hasta: `${fin.dia} de ${fin.mes}`,
    desde: `${despues.dia} de ${despues.mes}`,
  };
}

export const entero = (n: number) => new Intl.NumberFormat('es-EC', { maximumFractionDigits: 0 }).format(n);
const VERBO: Record<Tendencia, string> = { SUBE: 'suba', BAJA: 'baje', ESTABLE: 'siga parecido' };
export const lista = (v: (string | number)[]) => (v.length < 2 ? String(v[0] ?? '') : `${v.slice(0, -1).join(', ')} y ${v.at(-1)}`);

/** La frase que abre la pantalla. */
export function titular(lugar: string, v: Vigencia, tendencia: Tendencia | null): string {
  if (v.vencido) return `El pronóstico de ${lugar} ya venció`;
  return tendencia ? `Se espera que el dengue ${VERBO[tendencia]} en ${lugar}` : `Qué se espera del dengue en ${lugar}`;
}

/** Cómo le va frente a repetir el último dato, sin esconder dónde pierde. */
export function comparacion(errores: Record<string, Errores>): 'siempre' | 'promedio' | 'a-veces' {
  const filas = Object.values(errores);
  const gana = (k: 'mae' | 'rmse') => filas.every((e) => e.modelo[k] <= e.base_persistencia[k]);
  return !gana('mae') ? 'a-veces' : gana('rmse') ? 'siempre' : 'promedio';
}

/** Las que ya se publicaron, frente a lo que se había estimado para ellas. */
export function acierto(estimaciones: Previsto[], observado: Observado[]) {
  const casos = new Map(observado.map((o) => [o.fechaInicio, o.casos]));
  const pares = estimaciones.flatMap((e) => (casos.has(e.fechaInicio) ? [{ e, real: casos.get(e.fechaInicio)! }] : []));
  if (!pares.length) return null;
  return {
    total: pares.length,
    dentro: pares.filter(({ e, real }) => real >= e.inferior && real <= e.superior).length,
    encima: pares.filter(({ e, real }) => real > e.casos).length,
    semanas: pares.map(({ e }) => e.semana),
  };
}
