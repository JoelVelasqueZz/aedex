import { describe, expect, it } from 'vitest';
import { Pedido, VistaRotulos, repartir } from './rotulos';

const sitio = { a: [{ x: 200, y: 200 }, { x: 200, y: 300 }], b: [{ x: 210, y: 200 }, { x: 420, y: 200 }] } as Record<string, { x: number; y: number }[]>;
const vista = (v: Partial<VistaRotulos> = {}): VistaRotulos => ({
  puntosDe: (id) => sitio[id], esSuyo: () => true, marcas: [], margen: { izquierda: 0, derecha: 0, abajo: 0 }, ...v,
});
const pedido = (id: string, mas: Partial<Pedido> = {}): Pedido => ({ id, entero: [100, 40], corto: [60, 20], ...mas });
const nadie = new Map<string, string>();
const centro = (s: { caja: { x: number; y: number; ancho: number; alto: number } }) => [s.caja.x + s.caja.ancho / 2, s.caja.y + s.caja.alto / 2];

describe('reparto de los nombres de los cantones', () => {
  it('cada nombre va centrado en un sitio de su cantón y nadie pisa a nadie', () => {
    const s = repartir([pedido('a'), pedido('b')], vista(), [600, 400], nadie);
    expect(centro(s.get('a')!)).toEqual([200, 200]);
    expect(centro(s.get('b')!)).toEqual([420, 200]);
  });

  it('si una montaña lo tapa, prueba otro sitio; si no queda ninguno, no se pone', () => {
    const tapado = vista({ esSuyo: (_, _x, y) => y > 250 });
    const s = repartir([pedido('a'), pedido('b')], tapado, [600, 400], nadie);
    expect(centro(s.get('a')!)).toEqual([200, 300]);
    expect(s.has('b')).toBe(false);
  });

  it('no se mete bajo los botones de arriba ni bajo los paneles', () => {
    const s = repartir([pedido('a'), pedido('b')], vista({ margen: { izquierda: 300, derecha: 0, abajo: 0, arriba: 70 } }), [600, 400], nadie);
    expect([...s.keys()]).toEqual(['b']);
    expect(repartir([pedido('b')], vista({ margen: { izquierda: 0, derecha: 0, abajo: 0, arriba: 195 } }), [600, 400], nadie).size).toBe(0);
  });

  it('esquiva las ovitrampas', () => {
    const s = repartir([pedido('b')], vista({ marcas: [{ x: 205, y: 195, ancho: 10, alto: 10 }] }), [600, 400], nadie);
    expect(centro(s.get('b')!)).toEqual([420, 200]);
  });

  it('la llamada va al lado señalando dentro del cantón, y ningún nombre tapa su línea', () => {
    const s = repartir([pedido('a', { guia: true }), pedido('b')], vista(), [600, 400], nadie);
    const guia = s.get('a')!;
    expect(guia.hacia).toEqual({ x: 200, y: 200 });
    expect(guia.caja.x + guia.caja.ancho < 200 || guia.caja.x > 200).toBe(true);
    expect(centro(s.get('b')!)).toEqual([420, 200]);
  });

  it('prefiere un sitio donde quepa entero en su zona a otro donde solo cabe el centro', () => {
    const s = repartir([pedido('a')], vista({ dentro: (_, c) => c.y > 250 }), [600, 400], nadie);
    expect(centro(s.get('a')!)).toEqual([200, 300]);
  });

  it('conserva el sitio que tenía mientras le sirva', () => {
    const s = repartir([pedido('a')], vista(), [600, 400], new Map([['a', 'e1']]));
    expect(centro(s.get('a')!)).toEqual([200, 300]);
  });

  it('un nombre con llamada nunca se queda sin poner: va al lado, con su línea', () => {
    const estrecho = vista({ puntosDe: (id) => [{ x: id === 'a' ? 200 : 214, y: 200 }], esSuyo: (id, x) => (id === 'a' ? x < 208 : x >= 208) });
    expect(repartir([pedido('a'), pedido('b')], estrecho, [600, 400], nadie).size).toBe(1);
    const s = repartir([pedido('a', { llamada: true }), pedido('b', { llamada: true })], estrecho, [600, 400], nadie);
    expect(s.size).toBe(2);
    const fuera = [...s.values()].filter((x) => x.hacia);
    expect(fuera.length).toBeGreaterThan(0);
    const [p, q] = [...s.values()].map((x) => x.caja);
    expect(p.x + p.ancho <= q.x || q.x + q.ancho <= p.x || p.y + p.alto <= q.y || q.y + q.alto <= p.y).toBe(true);
  });
});
