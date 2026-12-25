/**
 * Lo que se enseña sin sesión: niveles, nunca cifras. Con menos de este mínimo de ovitrampas
 * leídas, la parroquia dice lo mismo que una sin lecturas: un conteo de 1 o 2 podría señalar una casa.
 */
export const MINIMO_LEIDAS = 5;

/** Qué parte de las ovitrampas leídas tenía huevos. La misma escala del panel (`web/src/app/core/partes.ts`). */
export type Nivel = 'sin' | '0' | '1' | '2' | '3';

export function nivelDe(leidas: number, positivas: number): Nivel {
  if (!leidas) return 'sin';
  const parte = positivas / leidas;
  return parte === 0 ? '0' : parte <= 0.25 ? '1' : parte <= 0.5 ? '2' : '3';
}

interface Conteo {
  leidas: number;
  positivas: number;
}

/** El cantón suma todas sus parroquias; el mínimo solo se aplica al detalle por parroquia. */
export function publicar(
  { cantones, parroquias }: { cantones: ({ canton: string } & Conteo)[]; parroquias: ({ codigo: string; canton: string } & Conteo)[] },
  nombres: ReadonlyMap<string, string>,
) {
  return {
    cantones: cantones.map(({ canton, leidas, positivas }) => ({ canton, nivel: nivelDe(leidas, positivas) })),
    parroquias: parroquias.map(({ codigo, canton, leidas, positivas }) => ({
      codigo, nombre: nombres.get(codigo) ?? codigo, canton, nivel: leidas < MINIMO_LEIDAS ? ('sin' as const) : nivelDe(leidas, positivas),
    })),
  };
}
