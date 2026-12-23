// Curvas de nivel reales de El Oro para la bienvenida y la entrada de la app móvil.
// Lee el recorte del panel y escribe movil/src/app/ui/curvas-trazos.ts. Uso: node scripts/relieve/curvas.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const { relieve: m } = JSON.parse(readFileSync('web/public/relieve/cantones.json', 'utf8'));
const planos = gunzipSync(readFileSync('web/public/relieve/alturas.bin'));
const n = m.ancho * m.alto;
const alturas = new Float32Array(n);
for (let fila = 0, i = 0; fila < m.alto; fila++) {
  let valor = 0;
  for (let c = 0; c < m.ancho; c++, i++) {
    valor += ((planos[i] | (planos[n + i] << 8)) << 16) >> 16;
    alturas[i] = valor * m.pasoM;
  }
}

// Un tramo vertical, de la costa a la cordillera, reducido y suavizado: pocas líneas y sin ruido
const PASO = 6;
const [X0, Y0, COLUMNAS, FILAS] = [Math.round(m.ancho * 0.42), Math.round(m.alto * 0.12), 58, 88];
let malla = Array.from({ length: FILAS }, (_, f) =>
  Array.from({ length: COLUMNAS }, (_, c) => {
    let suma = 0;
    for (let y = 0; y < PASO; y++) for (let x = 0; x < PASO; x++) suma += alturas[Math.min(m.alto - 1, Y0 + f * PASO + y) * m.ancho + Math.min(m.ancho - 1, X0 + c * PASO + x)];
    return suma / PASO ** 2;
  }),
);
const en = (f, c) => malla[Math.max(0, Math.min(FILAS - 1, f))][Math.max(0, Math.min(COLUMNAS - 1, c))];
for (let vez = 0; vez < 4; vez++)
  malla = malla.map((fila, f) => fila.map((v, c) => (4 * v + 2 * (en(f - 1, c) + en(f + 1, c) + en(f, c - 1) + en(f, c + 1)) + en(f - 1, c - 1) + en(f - 1, c + 1) + en(f + 1, c - 1) + en(f + 1, c + 1)) / 16));

/** Cuadros recorridos: cada celda aporta uno o dos tramos, que luego se unen por sus extremos. */
function curvas(nivel) {
  const tramos = [];
  for (let f = 0; f < FILAS - 1; f++)
    for (let c = 0; c < COLUMNAS - 1; c++) {
      const [a, b, d, e] = [malla[f][c], malla[f][c + 1], malla[f + 1][c + 1], malla[f + 1][c]];
      const corte = (p, q) => (nivel - p) / (q - p);
      const lados = [];
      if (a > nivel !== b > nivel) lados.push([c + corte(a, b), f]);
      if (b > nivel !== d > nivel) lados.push([c + 1, f + corte(b, d)]);
      if (e > nivel !== d > nivel) lados.push([c + corte(e, d), f + 1]);
      if (a > nivel !== e > nivel) lados.push([c, f + corte(a, e)]);
      for (let i = 0; i + 1 < lados.length; i += 2) tramos.push([lados[i], lados[i + 1]]);
    }
  const clave = (p) => p.map((v) => v.toFixed(4)).join();
  const porPunto = new Map();
  for (const t of tramos) for (const p of t) porPunto.set(clave(p), [...(porPunto.get(clave(p)) ?? []), t]);
  const usados = new Set();
  const seguir = (linea) => {
    for (;;) {
      const k = clave(linea.at(-1));
      const t = porPunto.get(k)?.find((x) => !usados.has(x));
      if (!t) return linea;
      usados.add(t);
      linea.push(clave(t[0]) === k ? t[1] : t[0]);
    }
  };
  return tramos.flatMap((t) => {
    if (usados.has(t)) return [];
    usados.add(t);
    return [seguir(seguir([t[0], t[1]]).reverse())];
  });
}

const E = 10;
const cifra = (v) => (v * E).toFixed(0);
const trazo = (linea) => {
  // Un punto de cada tres y curvas entre los puntos medios
  const p = linea.filter((_, i) => i % 3 === 0 || i === linea.length - 1);
  let d = `M${cifra(p[0][0])} ${cifra(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${cifra(p[i][0])} ${cifra(p[i][1])} ${cifra((p[i][0] + p[i + 1][0]) / 2)} ${cifra((p[i][1] + p[i + 1][1]) / 2)}`;
  return `${d}L${cifra(p.at(-1)[0])} ${cifra(p.at(-1)[1])}`;
};
const caminos = [40, 150, 350, 650, 1000, 1400, 1850, 2350, 2900].flatMap((nivel) => curvas(nivel).filter((l) => l.length > 24).map(trazo));
const salida = `// Generado por scripts/relieve/curvas.mjs: curvas de nivel de El Oro, de la costa a la cordillera
export const CAJA = '0 0 ${(COLUMNAS - 1) * E} ${(FILAS - 1) * E}';
export const TRAZOS = [
${caminos.map((d) => `  '${d}',`).join('\n')}
];
`;
writeFileSync('movil/src/app/ui/curvas-trazos.ts', salida);
console.log(`${caminos.length} curvas, ${(salida.length / 1024).toFixed(1)} kB`);
