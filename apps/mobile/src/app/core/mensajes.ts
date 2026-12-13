import { HttpErrorResponse } from '@angular/common/http';

/** Códigos de GeolocationPositionError, que no es un Error. */
const UBICACION: Record<number, string> = {
  1: 'el permiso está denegado; revísalo en Perfil, Ajustes, Permisos',
  2: 'el GPS no está disponible',
  3: 'tardó demasiado; prueba de nuevo a cielo abierto',
};

/** Fallos de getUserMedia, por nombre de la excepción. */
const CAMARA: Record<string, string> = {
  NotAllowedError: 'La cámara está bloqueada. Permítela en los ajustes del navegador o del teléfono y vuelve a intentar.',
  NotFoundError: 'No se encontró ninguna cámara en este equipo.',
  NotReadableError: 'Otra aplicación está usando la cámara. Ciérrala y vuelve a intentar.',
};

/** Mensaje legible de un error de cualquiera de los servicios. */
export function mensajeError(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'No hay conexión con el servidor';
    if (e.status >= 500 && !e.error?.message) return 'El servidor tuvo un problema. Inténtalo más tarde';
    const m = e.error?.message ?? e.error?.detail;
    if (m) return Array.isArray(m) ? m.join('. ') : String(m);
    return `El servidor respondió ${e.status}`;
  }
  const camara = CAMARA[(e as { name?: string } | null)?.name ?? ''];
  if (camara) return camara;
  if (e instanceof Error) return e.message;
  const { code, message } = (e ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === 'number' && UBICACION[code]) return UBICACION[code];
  return typeof message === 'string' ? message : String(e);
}
