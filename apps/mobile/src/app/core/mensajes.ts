import { HttpErrorResponse } from '@angular/common/http';

/** Códigos de GeolocationPositionError, que no es un Error. */
const UBICACION: Record<number, string> = {
  1: 'el permiso está denegado. Actívelo en los ajustes del navegador o del teléfono',
  2: 'el GPS no está disponible',
  3: 'se agotó el tiempo de espera; pruebe de nuevo a cielo abierto',
};

/** Mensaje legible de un error de cualquiera de los servicios. */
export function mensajeError(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'No hay conexión con el servidor';
    const m = e.error?.message ?? e.error?.detail;
    if (m) return Array.isArray(m) ? m.join('. ') : String(m);
    return `El servidor respondió ${e.status}`;
  }
  if (e instanceof Error) return e.message;
  const { code, message } = (e ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === 'number' && UBICACION[code]) return UBICACION[code];
  return typeof message === 'string' ? message : String(e);
}
