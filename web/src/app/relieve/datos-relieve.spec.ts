import { describe, expect, it } from 'vitest';
import { CantonGeo, Punto, cantonEn, puntosDentro } from './datos-relieve';

const canton = (id: string, ...anillos: Punto[][]): CantonGeo => ({ id, nombre: id, poligonos: anillos.map((a) => [a]) });

describe('sitios para el nombre de un cantón', () => {
  // Una L: su centro geométrico cae fuera
  const ele = canton('ele', [[0, 0], [1, 0], [1, 0.2], [0.2, 0.2], [0.2, 1], [0, 1], [0, 0]]);
  const isla = canton('isla', [[2, 2], [2.05, 2], [2.05, 2.05], [2, 2.05], [2, 2]], [[3, 3], [3.6, 3], [3.6, 3.6], [3, 3.6], [3, 3]]);

  it('todos quedan dentro del cantón y separados entre sí', () => {
    for (const c of [ele, isla]) {
      const puntos = puntosDentro(c);
      expect(puntos.length).toBeGreaterThan(2);
      for (const p of puntos) expect(cantonEn([c], p)).toBe(0);
      expect(new Set(puntos.map(String)).size).toBe(puntos.length);
    }
  });

  it('el primero es el más holgado: en un cantón con islas, la parte grande', () => {
    const [[x, y]] = puntosDentro(isla);
    expect(Math.hypot(x - 3.3, y - 3.3)).toBeLessThan(0.08);
  });
});
