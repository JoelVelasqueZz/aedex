import { HttpErrorResponse } from '@angular/common/http';

/** Códigos de GeolocationPositionError, que no es un Error. */
const UBICACION: Record<number, string> = {
  1: 'el permiso está denegado; revísalo en Más, Avanzado, Permisos',
  2: 'el GPS no está disponible',
  3: 'tardó demasiado; prueba de nuevo a cielo abierto',
};

/** Fallos de getUserMedia, por nombre de la excepción. */
const CAMARA: Record<string, string> = {
  NotAllowedError: 'La cámara está bloqueada. Permítela en los ajustes del navegador o del teléfono y vuelve a intentar.',
  NotFoundError: 'No se encontró ninguna cámara en este equipo.',
  NotReadableError: 'Otra aplicación está usando la cámara. Ciérrala y vuelve a intentar.',
};

/**
 * Lo que dice el servidor, con las palabras que usa la app: «ovitrampa», y sin «geocerca». Solo cambia lo que se lee; lo
 * guardado y lo que responde el servidor quedan igual.
 */
export const enPalabras = (texto: string): string =>
  texto.replace(/^Fuera de la geocerca/, 'Se tomó muy lejos').replace(/\b([Tt])rampa(s?)\b/g, (_, t: string, s: string) => (t === 'T' ? 'Ovitrampa' : 'ovitrampa') + s);

/** ¿Se rechazó por estar lejos? Repetir el envío no sirve: lleva la misma ubicación. */
export const porDistancia = (motivo: string | undefined): boolean => /^(Fuera de la geocerca|Se tomó muy lejos)/.test(motivo ?? '');

/** Con varias frases, la última también lleva su punto (los mensajes del servidor llegan sin él). */
export const puntuar = (texto: string): string => (/[.!?] \S/.test(texto) && !/[.!?…]$/.test(texto) ? `${texto}.` : texto);

/** Mensaje legible de un error de cualquiera de los servicios, para mostrarlo. */
export const mensajeError = (e: unknown): string => {
  const motivo = motivoError(e);
  return QUE_HACER[motivo] ?? enPalabras(motivo);
};

const SIN_SERVIDOR = 'No hay conexión con el servidor';
const FALLO_SERVIDOR = 'El servidor tuvo un problema. Inténtalo más tarde';

/** Lo que se añade solo al mostrarlo: junto a «Reintentar», «más tarde» diría lo contrario que el botón. */
const QUE_HACER: Record<string, string> = {
  [SIN_SERVIDOR]: 'No hay conexión con el servidor. Revisa tu internet y vuelve a intentar.',
  [FALLO_SERVIDOR]: 'El servidor tuvo un problema. Vuelve a intentar en un momento.',
};

/** El mismo mensaje tal como lo dijo el servidor: es el que se guarda en la cola. */
export function motivoError(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return SIN_SERVIDOR;
    if (e.status >= 500 && !e.error?.message) return FALLO_SERVIDOR;
    const m = e.error?.message ?? e.error?.detail;
    if (m) return Array.isArray(m) ? m.join('. ') : String(m);
    return 'No se pudo completar. Inténtalo de nuevo';
  }
  const camara = CAMARA[(e as { name?: string } | null)?.name ?? ''];
  if (camara) return camara;
  if (e instanceof Error) return e.message;
  const { code, message } = (e ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === 'number' && UBICACION[code]) return UBICACION[code];
  return typeof message === 'string' ? message : String(e);
}

/**
 * Código corto para decir por teléfono o en un mensaje: «E-RED» sin conexión, «E-503» si el
 * servidor respondió con ese estado, «E-APP» si falló dentro de la app.
 */
export function codigoError(e: unknown): string {
  if (e instanceof HttpErrorResponse) return e.status === 0 ? 'E-RED' : `E-${e.status}`;
  return 'E-APP';
}
