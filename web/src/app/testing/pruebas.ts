/** Utilidades solo para pruebas. */
import { CANTONES } from '../core/cantones';

/** Hoy los 14 cantones tienen datos: deja uno sin ellos, y devuelve cómo restaurarlo. */
export function sinDatosEn(id: string): () => void {
  const canton = CANTONES.find((c) => c.id === id)!;
  canton.conDatos = false;
  return () => { canton.conDatos = true; };
}

export const token = (claims: Record<string, unknown> = {}) =>
  `x.${btoa(JSON.stringify({ sub: '1', email: 'a@b.ec', rol: 'ADMIN', exp: Math.floor(Date.now() / 1000) + 3600, ...claims }))}.y`;
