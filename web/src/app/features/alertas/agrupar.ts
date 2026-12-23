import { esDeLaSemana } from '../../core/alertas';
import { Alerta } from '../../core/alertas-api';
import { SEVERIDADES, SeveridadAlerta } from '../../core/preferencias';

export interface GrupoZona {
  zona: string;
  items: Alerta[];
  /** «3 a 18 huevos»; vacío si ninguna trae conteo. */
  huevos: string;
  ultima: string;
}

const recientes = (a: Alerta, b: Alerta) => b.ocurrida_en.localeCompare(a.ocurrida_en) || b.id.localeCompare(a.id);

/** De la más grave a la más leve; dentro de cada una, la más reciente primero. */
export function porSeveridad(alertas: Alerta[]): Record<SeveridadAlerta, Alerta[]> {
  const orden = [...alertas].sort(recientes);
  return Object.fromEntries(SEVERIDADES.map((s) => [s, orden.filter((a) => a.severidad === s)])) as Record<SeveridadAlerta, Alerta[]>;
}

/** Las de los últimos 7 días primero, y entre ellas la de más huevos; después las anteriores, por fecha. */
export function deLaSemana(items: Alerta[], ahora: number): { orden: Alerta[]; semana: number } {
  const nueva = (a: Alerta) => esDeLaSemana(a, ahora);
  const semana = items.filter(nueva).sort((a, b) => (b.huevos ?? 0) - (a.huevos ?? 0) || recientes(a, b));
  return { orden: [...semana, ...items.filter((a) => !nueva(a))], semana: semana.length };
}

/** Las leves se repiten mucho en los mismos sitios: una línea por zona, primero la que más tiene. */
export function porZona(alertas: Alerta[]): GrupoZona[] {
  const zonas = new Map<string, Alerta[]>();
  for (const a of [...alertas].sort(recientes)) zonas.set(a.zona_id, [...(zonas.get(a.zona_id) ?? []), a]);
  return [...zonas]
    .map(([zona, items]) => {
      const n = items.flatMap((a) => (a.huevos === undefined ? [] : [a.huevos]));
      const [menos, mas] = [Math.min(...n), Math.max(...n)];
      return { zona, items, huevos: !n.length ? '' : menos === mas ? `${mas} ${mas === 1 ? 'huevo' : 'huevos'}` : `${menos} a ${mas} huevos`, ultima: items[0].ocurrida_en };
    })
    .sort((a, b) => b.items.length - a.items.length || b.ultima.localeCompare(a.ultima));
}

const plural = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`;

/** Lo que hay que saber al entrar: cuántas graves hubo en los últimos 7 días. */
export function titular(grupos: Record<SeveridadAlerta, Alerta[]>, ahora: number): string {
  const [criticas, altas] = (['CRITICA', 'ALTA'] as const).map((s) => deLaSemana(grupos[s], ahora).semana);
  if (!criticas && !altas) return 'Sin alertas graves en los últimos 7 días';
  const partes = [...(criticas ? [plural(criticas, 'alerta crítica', 'alertas críticas')] : []), ...(altas ? [criticas ? plural(altas, 'alta', 'altas') : plural(altas, 'alerta alta', 'alertas altas')] : [])];
  return `${partes.join(' y ')} en los últimos 7 días`;
}
