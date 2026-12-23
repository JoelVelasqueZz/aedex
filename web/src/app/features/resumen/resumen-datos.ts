/** Agregados para los gráficos del Resumen. */
import { semanaEpi } from '../../core/semana';
import { quitarSufijoSimulado } from '../../core/simulado';
import { Densidad } from '../mapa/tipos';

const SEMANA_MS = 7 * 86_400_000;
/** dd/mm en hora de Ecuador (UTC-5); es-EC no rellena el día con cero. */
const diaMes = (ms: number) => new Date(ms - 5 * 3_600_000).toISOString().slice(5, 10).split('-').reverse().join('/');

export interface Semana {
  semana: number;
  /** Domingo en que empieza, como dd/mm. */
  desde: string;
  focos: number;
  huevos: number;
}

/** Las `n` semanas epidemiológicas que terminan en la que empieza en `ultima`; las vacías, en cero. */
export function agruparSemanas(focos: { fecha: Date; huevos: number }[], ultima: Date, n = 12): Semana[] {
  return Array.from({ length: n }, (_, i) => {
    const inicio = ultima.getTime() - (n - 1 - i) * SEMANA_MS;
    const dentro = focos.filter((f) => f.fecha.getTime() >= inicio && f.fecha.getTime() < inicio + SEMANA_MS);
    return {
      semana: semanaEpi(new Date(inicio)).semana,
      desde: diaMes(inicio),
      focos: dentro.length,
      huevos: dentro.reduce((s, f) => s + f.huevos, 0),
    };
  });
}

export function topBarrios(lista: Densidad[], n: number) {
  return lista
    .filter((b) => b.focos > 0)
    .map((b) => ({ nombre: quitarSufijoSimulado(b.nombre), valor: b.focos }))
    .sort((a, b) => b.valor - a.valor || a.nombre.localeCompare(b.nombre))
    .slice(0, n);
}

/** El cantón con más huevos entre estos focos; sin cantón, la geobase es de Machala. */
export function lugarPrincipal(focos: { huevos: number; canton?: string }[]) {
  const m = new Map<string, { canton: string; focos: number; huevos: number }>();
  for (const f of focos) {
    const canton = f.canton ?? 'Machala';
    const x = m.get(canton) ?? { canton, focos: 0, huevos: 0 };
    m.set(canton, { canton, focos: x.focos + 1, huevos: x.huevos + f.huevos });
  }
  return [...m.values()].sort((a, b) => b.huevos - a.huevos || b.focos - a.focos || a.canton.localeCompare(b.canton))[0] ?? null;
}
