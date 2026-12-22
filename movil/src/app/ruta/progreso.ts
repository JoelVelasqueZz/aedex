import { Pendiente, esInspeccion } from '../cola/cola';

export type EstadoTrampa = 'PENDIENTE' | 'VISITADA' | 'RECHAZADA';

/**
 * No hay API que diga qué se visitó: se deduce en el teléfono con las visitas
 * anotadas hoy y lo que sigue en la cola.
 */
export function estadoTrampa(
  objetoId: string,
  visitadas: ReadonlySet<string>,
  cola: readonly Pendiente[],
  ahora = new Date(),
): EstadoTrampa {
  const id = objetoId.toLowerCase();
  const suyas = cola.filter((p) => esInspeccion(p.datos) && p.datos.objeto_id.toLowerCase() === id);
  if (suyas.some((p) => p.estado === 'rechazada')) return 'RECHAZADA';
  const deHoy = suyas.some((p) => new Date(p.creado).toDateString() === ahora.toDateString());
  return deHoy || visitadas.has(id) ? 'VISITADA' : 'PENDIENTE';
}

export function progreso(estados: readonly EstadoTrampa[]): { hechas: number; total: number; fraccion: number } {
  const hechas = estados.filter((e) => e === 'VISITADA').length;
  return { hechas, total: estados.length, fraccion: estados.length ? hechas / estados.length : 0 };
}

/** El «código» de una trampa es lo que se lee en ella: su nombre o su identificador. */
export function coincideCodigo(t: { objeto_id?: string; nombre?: string }, codigo: string): boolean {
  const buscado = codigo.trim().toLowerCase();
  return !buscado || `${t.nombre ?? ''} ${t.objeto_id ?? ''}`.toLowerCase().includes(buscado);
}

export function filtrar<T extends { trampa: { objeto_id?: string; nombre?: string; zona_id: string }; estado: EstadoTrampa }>(
  items: readonly T[],
  { zona, estado, codigo = '' }: { zona: string; estado: EstadoTrampa | ''; codigo?: string },
): T[] {
  return items.filter(
    (i) => (!zona || i.trampa.zona_id === zona) && (!estado || i.estado === estado) && coincideCodigo(i.trampa, codigo),
  );
}

export function distanciaLegible(metros: number | null): string {
  if (metros === null) return '';
  const redondo = Math.round(metros);
  return redondo < 1000 ? `${redondo} m` : `${(redondo / 1000).toFixed(1).replace('.', ',')} km`;
}

const TIPOS: Record<string, string> = { OVITRAMPA: 'Ovitrampa', PUNTO_CRITICO: 'Punto crítico', VIVIENDA: 'Vivienda' };

export const tipoLegible = (tipo: string): string => TIPOS[tipo] ?? 'Punto de control';
