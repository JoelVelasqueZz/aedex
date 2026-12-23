import { PARTES, fraseParte, nivelParte } from './partes';

describe('Color de un cantón', () => {
  it.each([
    [undefined, 'sin'], [{ leidas: 0, conHuevos: 0 }, 'sin'], [{ leidas: 5, conHuevos: 0 }, '0'],
    [{ leidas: 8, conHuevos: 2 }, '1'], [{ leidas: 8, conHuevos: 4 }, '2'], [{ leidas: 8, conHuevos: 5 }, '3'],
  ] as const)('%o → %s', (parte, nivel) => expect(nivelParte(parte)).toBe(nivel));

  it('sin lecturas nunca se confunde con cero', () => {
    expect(fraseParte(undefined)).toBe('Sin lecturas');
    expect(fraseParte({ leidas: 1, conHuevos: 0 })).toBe('0 de 1 leída con huevos');
    expect(PARTES.find((p) => p.nivel === 'sin')!.texto).toBe('Sin datos');
  });
});
