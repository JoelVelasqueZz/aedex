import { EstadoTrampa } from './progreso';

export interface Sector {
  id: string;
  nombre: string;
  total: number;
  /** Las que aún no se leyeron hoy (pendientes o rechazadas: hay que volver a hacerlas). */
  porLeer: number;
}

/**
 * La ruta agrupada por sector (zona): primero donde más falta, y a igual falta, por nombre.
 * Los sectores ya terminados quedan al final, para que lo urgente esté arriba.
 */
export function sectoresDe(items: readonly { trampa: { zona_id: string }; estado: EstadoTrampa }[], nombre: (zona: string) => string): Sector[] {
  const por = new Map<string, Sector>();
  for (const i of items) {
    const id = i.trampa.zona_id;
    const s = por.get(id) ?? { id, nombre: nombre(id), total: 0, porLeer: 0 };
    s.total++;
    if (i.estado !== 'VISITADA') s.porLeer++;
    por.set(id, s);
  }
  return [...por.values()].sort((a, b) => b.porLeer - a.porLeer || a.nombre.localeCompare(b.nombre, 'es'));
}
