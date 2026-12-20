/**
 * Semana epidemiológica (domingo a sábado; la 1 es la que contiene el 4 de enero), en hora de
 * Ecuador. Es la misma regla de epi-service, datos-service y el panel.
 */
const DIA = 86_400_000;
const SEMANA = 7 * DIA;
/** Ecuador: UTC-5 sin horario de verano. */
const DESFASE = 5 * 3_600_000;

export interface Semana {
  /** «AAAA-SS». */
  id: string;
  /** Domingo a las 00:00 de Ecuador. */
  desde: Date;
  /** Domingo siguiente a las 00:00 (no incluido). */
  hasta: Date;
}

const domingoDe = (ms: number) => ms - new Date(ms).getUTCDay() * DIA;

export function semanaDe(fecha: Date): Semana {
  const domingo = domingoDe(Math.floor((fecha.getTime() - DESFASE) / DIA) * DIA);
  // El miércoles decide a qué año pertenece la semana
  const anio = new Date(domingo + 3 * DIA).getUTCFullYear();
  const numero = Math.round((domingo - domingoDe(Date.UTC(anio, 0, 4))) / SEMANA) + 1;
  return {
    id: `${anio}-${String(numero).padStart(2, '0')}`,
    desde: new Date(domingo + DESFASE),
    hasta: new Date(domingo + SEMANA + DESFASE),
  };
}

export const restar = (semana: Semana, n: number): Semana => semanaDe(new Date(semana.desde.getTime() - n * SEMANA));

/** null si el texto no es una semana que exista. */
export function leerSemana(texto: string): Semana | null {
  const m = /^(\d{4})-(\d{2})$/.exec(texto);
  if (!m) return null;
  const primera = domingoDe(Date.UTC(Number(m[1]), 0, 4));
  const semana = semanaDe(new Date(primera + (Number(m[2]) - 1) * SEMANA + DESFASE));
  return semana.id === texto ? semana : null;
}
