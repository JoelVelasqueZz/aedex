const DIA = 86_400_000;
/** Ecuador: UTC-5 sin horario de verano. */
const DESFASE = 5 * 3_600_000;

/** Comienzo del día y de la semana (lunes) en hora de Ecuador. */
export function inicios(ahora = Date.now()): { hoy: Date; semana: Date } {
  const hoy = Math.floor((ahora - DESFASE) / DIA) * DIA;
  const desdeLunes = (new Date(hoy).getUTCDay() + 6) % 7;
  return { hoy: new Date(hoy + DESFASE), semana: new Date(hoy - desdeLunes * DIA + DESFASE) };
}
