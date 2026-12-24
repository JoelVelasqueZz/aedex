import { createHash } from 'node:crypto';
import { CATALOGO } from './catalogo';

/** Zonas y puntos que ya tenían QR impreso el 23/12/2026: ni su id, ni su orden, ni su lugar cambian. */
const CON_QR: [zona: string, puntos: number][] = [
  ['sim-machala-centro', 6], ['sim-machala-la-providencia', 5], ['sim-machala-las-brisas', 5], ['sim-machala-el-bosque', 5],
  ['sim-machala-puerto-bolivar', 4], ['sim-huaquillas-este', 5], ['sim-huaquillas-oeste', 5], ['sim-santa-rosa-norte', 5],
  ['sim-santa-rosa-sur', 5], ['sim-pasaje-norte', 5], ['sim-pasaje-sur', 5], ['sim-el-guabo', 6], ['sim-arenillas', 6],
  ['sim-pinas', 4], ['sim-portovelo', 4], ['sim-zaruma', 4], ['sim-balsas', 2], ['sim-marcabeli', 2],
];
const HUELLA = '2f3e36a37426447fbbd881c9b031eef25bde2e478fc512b2aecf8ff4592c8dc3';

describe('catálogo: lo que ya existía no se mueve', () => {
  it('las primeras 18 zonas y sus 83 puntos siguen iguales y en su sitio', () => {
    expect(CATALOGO.slice(0, 18).map((z) => z.id)).toEqual(CON_QR.map(([id]) => id));
    const antes = CATALOGO.slice(0, 18).map((z, i) => [z.id, z.canton, z.nombre, z.anillo, z.puntos.slice(0, CON_QR[i][1])]);
    expect(createHash('sha256').update(JSON.stringify(antes)).digest('hex')).toBe(HUELLA);
  });

  it('cada cantón llega a 10 ovitrampas y ninguna zona pisa a otra', () => {
    const cuantas = new Map<string, number>();
    for (const z of CATALOGO) cuantas.set(z.canton, (cuantas.get(z.canton) ?? 0) + z.puntos.length);
    expect(cuantas.size).toBe(14);
    for (const [canton, n] of cuantas) expect([canton, n >= 10]).toEqual([canton, true]);
    const caja = ({ anillo }: (typeof CATALOGO)[number]) => {
      const [xs, ys] = [anillo.map(([x]) => x), anillo.map(([, y]) => y)];
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    };
    const nuevas = CATALOGO.slice(18);
    for (const a of nuevas) {
      const [x0, y0, x1, y1] = caja(a);
      for (const { coordenadas: [x, y] } of a.puntos) expect(x > x0 && x < x1 && y > y0 && y < y1).toBe(true);
      for (const b of CATALOGO) {
        if (a === b) continue;
        const [u0, v0, u1, v1] = caja(b);
        expect([a.id, b.id, x0 <= u1 && u0 <= x1 && y0 <= v1 && v0 <= y1]).toEqual([a.id, b.id, false]);
      }
    }
  });
});
