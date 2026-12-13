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
