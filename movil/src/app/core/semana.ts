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

const corta = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** El domingo en que empieza una semana epidemiológica, a medianoche UTC. */
export const inicioDeSemana = (anio: number, semana: number): number => miercoles(anio, 0, 4) + ((semana - 1) * 7 - 3) * DIA;

/** Del domingo de una semana al sábado de otra: «6 dic al 2 ene». */
export function diasEntreSemanas(desde: [anio: number, semana: number], hasta: [anio: number, semana: number]): string {
  const domingo = ([anio, semana]: [number, number]) => miercoles(anio, 0, 4) + ((semana - 1) * 7 - 3) * DIA;
  return [domingo(desde), domingo(hasta) + 6 * DIA].map((d) => corta.format(d).replace('.', '')).join(' al ');
}

const larga = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** De un día a otro, para leerlo en una frase: «6 al 12 de diciembre» o «20 de diciembre al 16 de enero». */
export function diasEnPalabras(desde: number, hasta: number): string {
  const [a, b] = [desde, hasta].map((d) => larga.format(d));
  return `${a.split(' de ')[1] === b.split(' de ')[1] ? a.split(' de ')[0] : a} al ${b}`;
}

/** De qué domingo a qué sábado va una semana epidemiológica: «29 nov al 5 dic». */
export function diasDeSemana(anio: number, semana: number): string {
  const domingo = miercoles(anio, 0, 4) + ((semana - 1) * 7 - 3) * DIA;
  const [a, b] = [domingo, domingo + 6 * DIA].map((d) => corta.format(d).replace('.', ''));
  return `${a.split(' ').at(-1) === b.split(' ').at(-1) ? a.split(' ')[0] : a} al ${b}`;
}
