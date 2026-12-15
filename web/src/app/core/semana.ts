// Semana epidemiológica como la usa la OPS: de domingo a sábado; la 1 es la primera con cuatro días o más de enero.
const DIA = 86_400_000;
/** Ecuador continental: UTC-5 todo el año. */
const DESFASE = 5 * 3_600_000;

export interface SemanaEpi {
  anio: number;
  semana: number;
  /** Domingo a las 00:00 de Ecuador. */
  inicio: Date;
  /** Domingo siguiente a las 00:00 (no incluido). */
  fin: Date;
}

const domingoDe = (ms: number) => ms - new Date(ms).getUTCDay() * DIA;

export function semanaEpi(fecha: Date): SemanaEpi {
  const local = fecha.getTime() - DESFASE;
  const domingo = domingoDe(Math.floor(local / DIA) * DIA);
  // El miércoles decide a qué año pertenece la semana
  const anio = new Date(domingo + 3 * DIA).getUTCFullYear();
  const primera = domingoDe(Date.UTC(anio, 0, 4));
  return {
    anio,
    semana: Math.round((domingo - primera) / (7 * DIA)) + 1,
    inicio: new Date(domingo + DESFASE),
    fin: new Date(domingo + 7 * DIA + DESFASE),
  };
}
