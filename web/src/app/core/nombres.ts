/** Cómo se lee una ovitrampa: el lugar y, debajo, su código. Igual que en la app (movil/src/app/core/nombres.ts). */
export interface Rotulo {
  nombre: string;
  /** Vacío cuando el nombre ya es el código. */
  codigo: string;
}

/** «SIM-…-01» → «Marcabelí Centro, ovitrampa 1». Sin zona conocida, o con un código OV, se queda el código. */
export function rotular(codigo: string, zona: string | undefined): Rotulo {
  const numero = /^SIM-/i.test(codigo) ? Number(codigo.split('-').at(-1)) : 0;
  return numero && zona ? { nombre: `${zona}, ovitrampa ${numero}`, codigo } : { nombre: codigo, codigo: '' };
}
