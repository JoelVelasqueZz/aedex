/**
 * Color de un cantón: qué parte de sus ovitrampas leídas tenía huevos. Sale solo de las
 * ovitrampas, nunca de los casos ni del pronóstico. Sin lecturas no hay color: es «sin datos».
 */
export interface ParteCanton {
  leidas: number;
  conHuevos: number;
}

export type NivelParte = 'sin' | '0' | '1' | '2' | '3';

export function nivelParte(p: ParteCanton | undefined | null): NivelParte {
  if (!p?.leidas) return 'sin';
  const parte = p.conHuevos / p.leidas;
  return parte === 0 ? '0' : parte <= 0.25 ? '1' : parte <= 0.5 ? '2' : '3';
}

/** De la leyenda, de menos a más. */
export const PARTES: { nivel: NivelParte; texto: string }[] = [
  { nivel: '0', texto: 'Ninguna' },
  { nivel: '1', texto: 'Hasta 1 de cada 4' },
  { nivel: '2', texto: 'Hasta la mitad' },
  { nivel: '3', texto: 'Más de la mitad' },
  { nivel: 'sin', texto: 'Sin datos' },
];

export const fraseParte = (p: ParteCanton | undefined | null): string =>
  !p?.leidas ? 'Sin lecturas' : `${p.conHuevos} de ${p.leidas} ${p.leidas === 1 ? 'leída' : 'leídas'} con huevos`;
