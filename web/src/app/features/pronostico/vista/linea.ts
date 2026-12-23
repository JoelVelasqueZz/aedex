import { DatosLinea, Observado, Previsto } from './tipos';

export const SEMANAS_PASADAS = 26;

export interface Columna {
  fecha: string;
  semana: number;
  observado?: Observado;
  previsto?: Previsto;
  /** true: semana posterior a la última publicada. */
  futura: boolean;
  lluvia?: number;
  oni?: number;
}

/** Semana epidemiológica de un domingo: la 1 es la que contiene el 4 de enero. */
export function numeroSemana(fecha: string): number {
  const d = new Date(`${fecha}T00:00:00Z`);
  const inicio = (anio: number) => {
    const e = new Date(Date.UTC(anio, 0, 4));
    return e.getTime() - e.getUTCDay() * 86_400_000;
  };
  let anio = d.getUTCFullYear() + 1;
  while (d.getTime() < inicio(anio)) anio--;
  return Math.floor((d.getTime() - inicio(anio)) / (7 * 86_400_000)) + 1;
}

/** Semanas sin pronóstico que se llegan a dibujar: más allá, el hueco taparía lo que sí se sabe. */
const TOPE_HUECO = 8;

/** Una columna por semana, sin saltos, con todo alineado por su fecha de inicio. Con `hasta`, el eje llega a esa semana. */
export function columnas(d: DatosLinea, { pasadas = SEMANAS_PASADAS, hasta = '' }: { pasadas?: number; hasta?: string } = {}): Columna[] {
  const observadas = d.observado.slice(-pasadas);
  const fechas = [...observadas, ...d.estimaciones, ...d.pronostico].map((x) => x.fechaInicio).sort();
  if (!fechas.length) return [];
  const lluvia = new Map(d.lluvia.map((x) => [x.fechaInicio.slice(0, 10), x.lluviaMm]));
  const oni = new Map(d.oni.map((x) => [`${x.anio}-${String(x.mes).padStart(2, '0')}`, x.oni]));
  const salida: Columna[] = [];
  const ultima = Date.parse(`${fechas.at(-1)}T00:00:00Z`);
  const fin = hasta ? Math.max(ultima, Math.min(Date.parse(`${hasta}T00:00:00Z`), ultima + TOPE_HUECO * 7 * 86_400_000)) : ultima;
  for (let t = Date.parse(`${fechas[0]}T00:00:00Z`); t <= fin; t += 7 * 86_400_000) {
    const fecha = new Date(t).toISOString().slice(0, 10);
    // La semana cae en el mes de su miércoles
    const mes = new Date(t + 3 * 86_400_000).toISOString().slice(0, 7);
    salida.push({
      fecha,
      semana: numeroSemana(fecha),
      observado: observadas.find((x) => x.fechaInicio === fecha),
      previsto: d.pronostico.find((x) => x.fechaInicio === fecha) ?? d.estimaciones.find((x) => x.fechaInicio === fecha),
      futura: d.pronostico.some((x) => x.fechaInicio === fecha),
      lluvia: lluvia.get(fecha),
      oni: oni.get(mes),
    });
  }
  return salida;
}
