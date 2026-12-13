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

/** Los mismos límites que valida inspection-service. */
export function validarBorrador(b: Borrador): string[] {
  const errores: string[] = [];
  if (!b.estado) errores.push('Indique si la trampa tiene agua o está seca');
  if (b.huevos === null || !Number.isInteger(b.huevos) || b.huevos < 0 || b.huevos > 100_000) {
    errores.push('El conteo de huevos debe ser un número entero entre 0 y 100000');
  }
  if (b.observaciones.length > 1000) errores.push('Las observaciones admiten hasta 1000 caracteres');
  if (!b.gps) errores.push('Falta la ubicación GPS');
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
  if (!gps) return { clase: 'vt-chip--medio', icono: 'warning', texto: 'Sin ubicación' };
  if (metros === null) return { clase: 'vt-chip--bajo', icono: 'checkmark-circle', texto: 'Ubicación lista' };
  return metros <= GEOCERCA_M
    ? { clase: 'vt-chip--bajo', icono: 'checkmark-circle', texto: `A ${metros} m de la trampa` }
    : { clase: 'vt-chip--critico', icono: 'alert-circle', texto: `A ${metros} m: fuera del rango` };
}
