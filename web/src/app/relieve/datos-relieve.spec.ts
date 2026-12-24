import { describe, expect, it } from 'vitest';
import { CantonGeo, Punto, TONOS, cantonEn, mascaraMar, numerar, puntosDentro, tonos, tonosUnicos } from './datos-relieve';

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

describe('tonos de las zonas', () => {
  const cuadro = (id: string, x: number, y: number, l = 1) => canton(id, [[x, y], [x + l, y], [x + l, y + l], [x, y + l], [x, y]]);

  it('las vecinas nunca repiten tono y no se usan más de los que hay', () => {
    const tablero = Array.from({ length: 16 }, (_, i) => cuadro(`c${i}`, i % 4, Math.floor(i / 4)));
    const t = tonos(tablero);
    expect(Math.max(...t.values())).toBeLessThan(TONOS);
    for (let i = 0; i < 16; i++) {
      if (i % 4 < 3) expect(t.get(`c${i}`)).not.toBe(t.get(`c${i + 1}`));
      if (i < 12) expect(t.get(`c${i}`)).not.toBe(t.get(`c${i + 4}`));
    }
  });

  it('una cabecera tapada por sus urbanas no gasta tono', () => {
    const t = tonos([cuadro('cabecera', 0, 0, 2), cuadro('a', 0, 0), cuadro('b', 1, 0), cuadro('c', 0, 1), cuadro('d', 1, 1), cuadro('e', 2, 0)]);
    expect(new Set(['a', 'b', 'c', 'd', 'e'].map((x) => t.get(x))).size).toBe(5);
  });

  it('dentro de un cantón ninguna parroquia repite el suyo, y la cabecera tapada no gasta', () => {
    const doce = Array.from({ length: 12 }, (_, i) => cuadro(`p${i}`, i % 4, Math.floor(i / 4)));
    const t = tonosUnicos([cuadro('cabecera', 0, 0, 2), ...doce], new Set(['cabecera']));
    expect([...doce.map((c) => t.get(c.id)!)].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('en la numeración la última forma queda encima', () => {
    expect([...numerar([cuadro('a', 0, 0, 2), cuadro('b', 1, 1)], [0, 0, 2, 2], 2, 2)]).toEqual([1, 2, 1, 1]);
  });
});

describe('el mar', () => {
  it('es lo unido al golfo por un paso ancho; charcos, camaroneras y canales estrechos, no', () => {
    const [w, h] = [60, 40];
    const metros = new Float32Array(w * h).fill(5);
    const llenar = (x0: number, x1: number, y0: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) metros[y * w + x] = 0; };
    llenar(0, 25, 0, 40); // el golfo
    llenar(25, 40, 20, 21); // un canal
    llenar(40, 50, 14, 26); // la laguna a la que llega
    llenar(52, 56, 2, 6); // un charco
    const mar = mascaraMar(metros, w, h);
    const en = (x: number, y: number) => mar[y * w + x];
    expect(en(8, 20)).toBeGreaterThan(0.95);
    for (const [x, y] of [[33, 20], [45, 20], [54, 4], [57, 35]]) expect(en(x, y)).toBeLessThan(0.05);
  });
});
