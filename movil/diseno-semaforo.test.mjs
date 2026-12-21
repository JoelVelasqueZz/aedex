// Contraste del sistema de diseño nuevo: semáforo, superficie elevada y alto contraste.
// Complementa diseno.test.mjs (que no se toca): mismas fórmulas, otros pares y los dos temas de alto contraste.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('./src/', import.meta.url));
const tokens = readFileSync(`${SRC}theme/tokens.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const bloque = (selector) => {
  const inicio = tokens.indexOf(`${selector} {`);
  assert.ok(inicio >= 0, `falta el bloque ${selector}`);
  const cuerpo = tokens.slice(tokens.indexOf('{', inicio) + 1, tokens.indexOf('}', inicio));
  return Object.fromEntries([...cuerpo.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};

// Mismo orden que la cascada: a igual especificidad gana el bloque que va después en el archivo
const claro = bloque(':root');
const oscuro = { ...claro, ...bloque(':root.ion-palette-dark') };
const contrasteClaro = { ...claro, ...bloque(':root.vt-contraste') };
const contrasteOscuro = { ...oscuro, ...bloque(':root.vt-contraste'), ...bloque(':root.vt-contraste.ion-palette-dark') };
const TEMAS = { claro, oscuro, 'claro con alto contraste': contrasteClaro, 'oscuro con alto contraste': contrasteOscuro };
const ALTO = ['claro con alto contraste', 'oscuro con alto contraste'];

const color = (tema, nombre) => {
  const v = tema[nombre];
  assert.ok(v?.startsWith('#'), `--${nombre} debe ser un color #rrggbb`);
  return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
};
const luz = (c) =>
  c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const contraste = (tema, frente, fondo) => {
  const [x, y] = [luz(color(tema, frente)), luz(color(tema, fondo))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const fallos = (tema, pares, minimo) =>
  pares
    .map(([f, b]) => [f, b, contraste(tema, f, b)])
    .filter(([, , r]) => r < minimo)
    .map(([f, b, r]) => `--${f} sobre --${b}: ${r.toFixed(2)}`);

const SUPERFICIES = ['fondo', 'superficie', 'elevada'];
const cruce = (frentes) => frentes.flatMap((f) => SUPERFICIES.map((b) => [f, b]));
const NIVELES = ['verde', 'amarillo', 'naranja', 'rojo'];
const TEXTO = [
  ...cruce(['texto', 'titulo', 'suave', 'acento-texto', 'peligro-texto']),
  ['sobre-acento', 'acento'],
  ['sobre-peligro', 'peligro'],
  ['ok-texto', 'ok-fondo'],
  ['aviso-texto', 'aviso-fondo'],
  ['peligro-texto', 'peligro-fondo'],
  ['acento-texto', 'acento-fondo'],
  ['texto', 'neutro-fondo'],
  ...NIVELES.map((n) => [`sem-${n}-texto`, `sem-${n}-fondo`]),
];

for (const [nombre, tema] of Object.entries(TEMAS)) {
  test(`${nombre}: texto, semáforo y superficie elevada llegan a 4,5:1`, () => assert.deepEqual(fallos(tema, TEXTO, 4.5), []));
  test(`${nombre}: bordes de control llegan a 3:1`, () => assert.deepEqual(fallos(tema, cruce(['borde-control']), 3), []));
  test(`${nombre}: el contorno del depósito (texto del nivel) se ve sobre la superficie`, () =>
    assert.deepEqual(fallos(tema, NIVELES.flatMap((n) => [[`sem-${n}-texto`, 'superficie']]), 3), []));
}

test('tema claro: texto, títulos y secundario llegan a 7:1 también sobre la superficie elevada', () =>
  assert.deepEqual(fallos(claro, cruce(['texto', 'titulo', 'suave']), 7), []));

for (const nombre of ALTO) {
  test(`${nombre}: texto, semáforo y bordes llegan a 7:1`, () => {
    const t = TEMAS[nombre];
    const pares = [
      ...cruce(['texto', 'titulo', 'suave', 'acento-texto', 'borde-control']),
      ['sobre-acento', 'acento'],
      ...NIVELES.map((n) => [`sem-${n}-texto`, `sem-${n}-fondo`]),
    ];
    assert.deepEqual(fallos(t, pares, 7), []);
  });
}

test('el agua del semáforo no se confunde: los cuatro colores del tema son distintos entre sí', () => {
  for (const tema of [claro, oscuro]) {
    const aguas = NIVELES.map((n) => tema[`sem-${n}-agua`]);
    assert.equal(new Set(aguas).size, 4);
  }
});
