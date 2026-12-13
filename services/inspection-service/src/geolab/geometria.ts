import { Anillo, Posicion, RADIO_TIERRA_M } from './modelo';

/**
 * Área de un anillo en km², con la fórmula del cordón sobre una proyección
 * equirectangular local (la longitud se escala por el coseno de la latitud media).
 * Es una APROXIMACIÓN, no un cálculo geodésico: vale para una zona pequeña y
 * cercana al ecuador como Machala, con error muy por debajo del 1 % en
 * polígonos de pocos km².
 */
export function areaKm2(anillo: Anillo): number {
  const vertices = anillo.slice(0, -1);
  const latMedia = vertices.reduce((s, [, lat]) => s + lat, 0) / vertices.length;
  const porGrado = (RADIO_TIERRA_M * Math.PI) / 180;
  const kx = porGrado * Math.cos((latMedia * Math.PI) / 180);
  const [x0, y0] = anillo[0];
  const m = anillo.map(([x, y]) => [(x - x0) * kx, (y - y0) * porGrado]);
  const doble = m.slice(0, -1).reduce((s, [x, y], i) => s + (x * m[i + 1][1] - m[i + 1][0] * y), 0);
  return Math.abs(doble) / 2 / 1e6;
}

/** ¿El punto está dentro del anillo? (rayo horizontal, plano). */
export function dentro([x, y]: Posicion, anillo: Anillo): boolean {
  let interior = false;
  for (let i = 0; i < anillo.length - 1; i++) {
    const [ax, ay] = anillo[i];
    const [bx, by] = anillo[i + 1];
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) interior = !interior;
  }
  return interior;
}

const giro = ([ax, ay]: Posicion, [bx, by]: Posicion, [cx, cy]: Posicion) =>
  Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));

/** ¿c, alineado con a-b, cae sobre el segmento? */
const sobre = (a: Posicion, b: Posicion, c: Posicion) =>
  c[0] >= Math.min(a[0], b[0]) && c[0] <= Math.max(a[0], b[0]) &&
  c[1] >= Math.min(a[1], b[1]) && c[1] <= Math.max(a[1], b[1]);

function seCortan(a: Posicion, b: Posicion, c: Posicion, d: Posicion): boolean {
  const g1 = giro(a, b, c);
  const g2 = giro(a, b, d);
  const g3 = giro(c, d, a);
  const g4 = giro(c, d, b);
  if (g1 !== g2 && g3 !== g4) return true;
  return (
    (g1 === 0 && sobre(a, b, c)) || (g2 === 0 && sobre(a, b, d)) ||
    (g3 === 0 && sobre(c, d, a)) || (g4 === 0 && sobre(c, d, b))
  );
}

/** Dos polígonos se traslapan (o se tocan) si se cortan sus bordes o uno contiene al otro. */
export function seTraslapan(a: Anillo, b: Anillo): boolean {
  for (let i = 0; i < a.length - 1; i++) {
    for (let j = 0; j < b.length - 1; j++) {
      if (seCortan(a[i], a[i + 1], b[j], b[j + 1])) return true;
    }
  }
  return dentro(a[0], b) || dentro(b[0], a);
}
