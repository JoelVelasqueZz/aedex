/** Fechas en hora de Ecuador (UTC-5 todo el año). */
const ZONA = 'America/Guayaquil';
const completa = new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONA });
const relativa = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const PASOS: [Intl.RelativeTimeFormatUnit, number][] = [['day', 86_400], ['hour', 3_600], ['minute', 60]];

const soloDia = new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: ZONA });

export const dia = (iso: string) => soloDia.format(new Date(iso));
export const fechaHora = (iso: string) => completa.format(new Date(iso));

export function hace(iso: string, ahora = Date.now()): string {
  const s = (new Date(iso).getTime() - ahora) / 1000;
  const paso = PASOS.find(([, largo]) => Math.abs(s) >= largo);
  return paso ? relativa.format(Math.round(s / paso[1]), paso[0]) : 'ahora';
}

const medianoche = (dia: string) => new Date(`${dia}T00:00:00-05:00`);
/** Límite inferior (incluido) de un campo de fecha. */
export const desdeDia = (dia: string) => (dia ? medianoche(dia).toISOString() : undefined);
/** Límite superior (excluido): la medianoche del día siguiente, para que el día entre entero. */
export const hastaDia = (dia: string) => (dia ? new Date(medianoche(dia).getTime() + 86_400_000).toISOString() : undefined);
