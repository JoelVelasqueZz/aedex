import { Foto } from '../componentes/fotos';
import { ApiHistorial, InspeccionPropia } from './api-historial';

const dia = new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** Las fotos de una visita propia, listas para verse en pequeño y ampliarse. `conFecha`: cuando no está ya al lado. */
export function fotosDeVisita(api: ApiHistorial, v: InspeccionPropia, conFecha = false): Foto[] {
  const fecha = dia.format(new Date(v.timestamp));
  return (v.fotos ?? []).map((id, n) => ({
    id: `${v.id}/${id}`,
    alt: `Foto ${n + 1} de tu visita del ${fecha}`,
    ...(conFecha && { pie: fecha }),
    mini: () => api.foto(v.id, id, true),
    completa: () => api.foto(v.id, id),
  }));
}
