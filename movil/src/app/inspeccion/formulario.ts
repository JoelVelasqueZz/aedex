export interface Gps {
  lat: number;
  lng: number;
  precision?: number;
}

export interface Borrador {
  estado?: 'CON_AGUA' | 'SECA';
  huevos: number | null;
  observaciones: string;
  gps?: Gps;
}

/**
 * Los mismos límites que valida inspection-service, dichos como instrucciones:
 * cada mensaje es una frase completa que dice qué hacer.
 */
export const validarBorrador = (b: Borrador): string[] => Object.values(erroresPorCampo(b));

export type CampoInspeccion = 'estado' | 'huevos' | 'observaciones' | 'gps';

/** Lo mismo, pero sabiendo de qué campo es cada frase, para mostrarla junto a él. */
export function erroresPorCampo(b: Borrador): Partial<Record<CampoInspeccion, string>> {
  const errores: Partial<Record<CampoInspeccion, string>> = {};
  if (!b.estado) errores.estado = 'Indica si la ovitrampa tiene agua o está seca.';
  if (b.huevos === null) {
    errores.huevos = 'Escribe cuántos huevos contaste, aunque sean 0.';
  } else if (!Number.isInteger(b.huevos) || b.huevos < 0 || b.huevos > 100_000) {
    errores.huevos = 'Los huevos se cuentan con un número entero, de 0 a 100 000.';
  }
  if (b.observaciones.length > 1000) errores.observaciones = 'Acorta las observaciones: caben hasta 1000 letras.';
  if (!b.gps) errores.gps = 'Falta tu ubicación. Toca «Reintentar», junto a la ubicación.';
  return errores;
}

/** Radio de la geocerca que aplica inspection-service; aquí solo orienta. */
export const GEOCERCA_M = 30;

/** Botones − y + del contador: entero entre 0 y el máximo que admite el servidor. */
export function ajustarHuevos(valor: number | string | null, paso: number): number {
  const actual = Math.trunc(Number(valor)) || 0;
  return Math.min(100_000, Math.max(0, actual + paso));
}

export function chipUbicacion(buscando: boolean, gps: Gps | undefined, metros: number | null) {
  if (buscando) return { clase: '', icono: 'locate-outline', texto: 'Buscando ubicación' };
  if (!gps) return { clase: 'vt-chip--medio', icono: 'warning-outline', texto: 'Sin ubicación' };
  const margen = gps.precision === undefined ? '' : ` (±${Math.round(gps.precision)} m)`;
  if (metros !== null && metros > GEOCERCA_M) {
    return { clase: 'vt-chip--critico', icono: 'alert-circle-outline', texto: `A ${metros} m: fuera del rango${margen}` };
  }
  // Con un error mayor que la geocerca la distancia no dice nada fiable
  if ((gps.precision ?? 0) > GEOCERCA_M) return { clase: 'vt-chip--medio', icono: 'warning-outline', texto: `GPS poco preciso${margen}` };
  const texto = metros === null ? 'Ubicación lista' : `A ${metros} m de la ovitrampa`;
  return { clase: 'vt-chip--bajo', icono: 'checkmark-circle-outline', texto: texto + margen };
}
