const DIA = 86_400_000;

/** El miércoles de la semana (domingo a sábado) de una fecha, a medianoche UTC. */
const miercoles = (anio: number, mes: number, dia: number): number => {
  const d = new Date(Date.UTC(anio, mes, dia));
  return d.getTime() + (3 - d.getUTCDay()) * DIA;
};

/**
 * Semana epidemiológica (`AAAA-SS`), la misma que usa epi-service: de domingo a sábado, y la semana 1
 * es la primera con al menos cuatro días del año. `desplazar` mueve la fecha en semanas.
 */
export function semanaDe(fecha: Date, desplazar = 0): string {
  const mie = miercoles(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + desplazar * 7);
  const anio = new Date(mie).getUTCFullYear();
  // La semana 1 es la que contiene el 4 de enero
  const primera = miercoles(anio, 0, 4);
  return `${anio}-${String(Math.round((mie - primera) / (7 * DIA)) + 1).padStart(2, '0')}`;
}
