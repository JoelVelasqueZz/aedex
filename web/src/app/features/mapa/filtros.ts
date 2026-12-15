export interface Filtros {
  barrio: string;
  huevosMin: number | null;
  huevosMax: number | null;
  /** Días como los entrega <input type="date">: AAAA-MM-DD. */
  desde: string;
  hasta: string;
}

export const SIN_FILTROS: Filtros = { barrio: '', huevosMin: null, huevosMax: null, desde: '', hasta: '' };

// Ecuador continental no tiene horario de verano
const ZONA = '-05:00';
const inicio = (dia: string) => `${dia}T00:00:00${ZONA}`;
const fin = (dia: string) => `${dia}T23:59:59.999${ZONA}`;
const fechaCorta = (dia: string) => dia.split('-').reverse().join('/');

/** Parámetros de consulta para /api/geolab (solo los que están puestos). */
export function parametros(f: Filtros): Record<string, string> {
  const p: Record<string, string> = {};
  if (f.barrio) p['barrio'] = f.barrio;
  if (f.huevosMin !== null) p['huevos_min'] = String(f.huevosMin);
  if (f.huevosMax !== null) p['huevos_max'] = String(f.huevosMax);
  if (f.desde) p['desde'] = inicio(f.desde);
  if (f.hasta) p['hasta'] = fin(f.hasta);
  return p;
}

export function validar(f: Filtros): string | null {
  const entero = (n: number | null) => n === null || (Number.isInteger(n) && n >= 0);
  if (!entero(f.huevosMin) || !entero(f.huevosMax)) return 'Los huevos deben ser un número entero, 0 o más.';
  if (f.huevosMin !== null && f.huevosMax !== null && f.huevosMin > f.huevosMax) {
    return 'El mínimo de huevos no puede ser mayor que el máximo.';
  }
  if (f.desde && f.hasta && f.desde > f.hasta) return 'La fecha «desde» no puede ser posterior a «hasta».';
  return null;
}

export interface Etiqueta {
  claves: (keyof Filtros)[];
  texto: string;
}

export function etiquetas(f: Filtros, barrios: Map<string, string>): Etiqueta[] {
  const lista: Etiqueta[] = [];
  if (f.barrio) lista.push({ claves: ['barrio'], texto: `Barrio: ${barrios.get(f.barrio) ?? f.barrio}` });
  const { huevosMin: min, huevosMax: max } = f;
  if (min !== null || max !== null) {
    const rango = min === null ? `hasta ${max}` : max === null ? `${min} o más` : `${min} a ${max}`;
    lista.push({ claves: ['huevosMin', 'huevosMax'], texto: `Huevos: ${rango}` });
  }
  if (f.desde) lista.push({ claves: ['desde'], texto: `Desde ${fechaCorta(f.desde)}` });
  if (f.hasta) lista.push({ claves: ['hasta'], texto: `Hasta ${fechaCorta(f.hasta)}` });
  return lista;
}
