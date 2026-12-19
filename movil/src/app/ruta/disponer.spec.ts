import { disponer } from './disponer';

const p = (id: string, x: number, y: number) => ({ id, x, y });

describe('disponer marcadores', () => {
  it('los lejanos se quedan donde están', () => {
    expect(disponer([p('a', 0, 0), p('b', 200, 0)], false)).toEqual([
      { ids: ['a'], x: 0, y: 0 },
      { ids: ['b'], x: 200, y: 0 },
    ]);
  });

  it('de lejos, los que se encimarían forman un grupo', () => {
    expect(disponer([p('a', 0, 0), p('b', 20, 10), p('c', 200, 0)], false)).toEqual([
      { ids: ['a', 'b'], x: 10, y: 5 },
      { ids: ['c'], x: 200, y: 0 },
    ]);
  });

  it('de cerca se separan alrededor de su centro, aunque estén en el mismo punto', () => {
    for (const n of [2, 3, 6]) {
      const juntos = Array.from({ length: n }, (_, i) => p(`t${i}`, 100, 100));
      const salida = disponer(juntos, true);
      expect(salida.map((m) => m.ids.length)).toEqual(Array(n).fill(1));
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const dx = Math.abs(salida[i].x - salida[j].x);
          const dy = Math.abs(salida[i].y - salida[j].y);
          expect(dx >= 64 || dy >= 48).toBe(true);
        }
      }
    }
  });
});
