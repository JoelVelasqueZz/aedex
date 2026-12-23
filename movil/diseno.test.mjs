// Reglas de diseño de la app: contraste de los tokens, escalas y tamaños táctiles.
// Mismo criterio que web/test/diseno.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('./src/', import.meta.url));
const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '');
const tokens = sinComentarios(readFileSync(`${SRC}theme/tokens.css`, 'utf8'));

const bloque = (selector) => {
  const inicio = tokens.indexOf(`${selector} {`);
  assert.ok(inicio >= 0, `falta el bloque ${selector}`);
  const cuerpo = tokens.slice(tokens.indexOf('{', inicio) + 1, tokens.indexOf('}', inicio));
  return Object.fromEntries([...cuerpo.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};
const claro = bloque(':root');
const TEMAS = { claro, oscuro: { ...claro, ...bloque(':root.ion-palette-dark') } };

const color = (tema, nombre) => {
  const v = tema[nombre];
  assert.ok(v?.startsWith('#'), `--${nombre} debe ser un color #rrggbb`);
  return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
};
const luz = (c) =>
  c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const contraste = (tema, frente, fondo) => {
  const [x, y] = [luz(color(tema, frente)), luz(color(tema, fondo))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const fallos = (tema, pares, minimo) =>
  pares
    .map(([f, b]) => [f, b, contraste(tema, f, b)])
    .filter(([, , r]) => r < minimo)
    .map(([f, b, r]) => `--${f} sobre --${b}: ${r.toFixed(2)}`);

const FONDOS = ['fondo', 'superficie'];
const cruce = (frentes) => frentes.flatMap((f) => FONDOS.map((b) => [f, b]));
const PARES = [
  ...cruce(['texto', 'titulo', 'suave', 'acento-texto', 'peligro-texto']),
  ['sobre-acento', 'acento'],
  ['sobre-peligro', 'peligro'],
  ['sobre-aviso', 'aviso'],
  ['aviso-texto', 'aviso-fondo'],
  ['ok-texto', 'ok-fondo'],
  ['peligro-texto', 'peligro-fondo'],
  ['acento-texto', 'acento-fondo'],
  ['texto', 'acento-fondo'],
  ['texto', 'neutro-fondo'],
  ...['critica', 'alta', 'media', 'baja'].map((s) => [`sev-${s}-texto`, `sev-${s}-fondo`]),
];

for (const [nombre, tema] of Object.entries(TEMAS)) {
  test(`tema ${nombre}: el texto llega a 4,5:1`, () => assert.deepEqual(fallos(tema, PARES, 4.5), []));
  test(`tema ${nombre}: bordes de control y foco llegan a 3:1`, () =>
    assert.deepEqual(fallos(tema, cruce(['borde-control', 'acento-texto']), 3), []));
}

test('tema claro (al sol): texto, títulos y secundario llegan a 7:1', () =>
  assert.deepEqual(fallos(TEMAS.claro, cruce(['texto', 'titulo', 'suave']), 7), []));

test('toques: 48 px como mínimo y 56 px en la acción principal', () => {
  assert.ok(parseInt(claro['tactil'], 10) >= 48);
  assert.ok(parseInt(claro['tactil-principal'], 10) >= 56);
});

const archivos = readdirSync(SRC, { recursive: true })
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => /\.(scss|css|ts|html)$/.test(f) && !f.endsWith('.spec.ts') && f !== 'theme/tokens.css');
const leer = (f) => sinComentarios(readFileSync(SRC + f, 'utf8'));
const buscar = (regla) => archivos.flatMap((f) => [...leer(f).matchAll(regla)].map((m) => `${f}: ${m[0].trim()}`));

/** Solo CSS: hojas de estilo y bloques `styles:` de los componentes. */
const css = archivos.flatMap((f) => {
  if (f.endsWith('.html')) return [];
  if (!f.endsWith('.ts')) return [[f, leer(f)]];
  return [...leer(f).matchAll(/styles:\s*`([^`]*)`/g)].map((m) => [f, m[1]]);
});
const declaraciones = (propiedades) => {
  const regla = new RegExp(`(?<![-\\w])(${propiedades})\\s*:\\s*([^;}]+)`, 'g');
  return css.flatMap(([f, s]) => [...s.matchAll(regla)].map((m) => ({ f, prop: m[1], valor: m[2].trim() })));
};
const malas = (lista, valido) => lista.filter((d) => !valido(d.valor)).map((d) => `${d.f}: ${d.prop}: ${d.valor}`);

test('colores: solo en tokens.css', () => {
  assert.deepEqual(buscar(/(?<![&\w])#[0-9a-fA-F]{3,8}(?![-\w])|\b(rgb|hsl)a?\(/g), []);
});

test('sin degradados', () => {
  assert.deepEqual(buscar(/(linear|radial|conic)-gradient\((?!to right, black)/g), []);
});

test('sin emoji', () => {
  assert.deepEqual(buscar(/(?![©®™])\p{Extended_Pictographic}/gu), []);
});

test('radios: solo los dos tokens (o círculos)', () => {
  const lista = declaraciones('border(?:-[a-z]+)*-radius|--border-radius');
  const valido = (v) => v.replace(/!important/, '').trim().split(/\s+/).every((x) => /^(var\(--radio-[sl]\)|50%|0)$/.test(x));
  assert.deepEqual(malas(lista, valido), []);
});

test('letra: solo los tamaños de la escala', () => {
  assert.deepEqual(malas(declaraciones('font-size'), (v) => /^(var\(--(letra|icono)(-[\w]+)*\)|inherit)( !important)?$/.test(v)), []);
  assert.deepEqual(malas(declaraciones('font'), (v) => v === 'inherit' || /var\(--letra-[\w-]+\)/.test(v)), []);
});

test('espacios: margin, padding y gap solo con la escala', () => {
  const lados = '(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?';
  const lista = declaraciones(`(?:margin|padding)${lados}|(?:row-|column-)?gap|--padding-(?:start|end|top|bottom)`);
  const valido = (v) =>
    v
      .replace(/!important/, '')
      .replace(/calc\((?:[\s\d.*+\-/]|var\(--[\w-]+(?:,\s*0px)?\))+\)/g, '0')
      .trim()
      .split(/\s+/)
      .every((x) => /^(0|auto|var\(--espacio-[1-7]\))$/.test(x));
  assert.deepEqual(malas(lista, valido), []);
});

/** El gesto de Android pulsa la flecha (core/volver.ts): una flecha sin marca no volvería. */
test('volver: toda flecha propia lleva data-volver y toda barra con título tiene su flecha', () => {
  const pantallas = archivos.filter((f) => /<ion-toolbar/.test(leer(f)) && !f.startsWith('app/catalogo/'));
  assert.ok(pantallas.length >= 10);
  assert.deepEqual(pantallas.filter((f) => !/<ion-back-button|data-volver/.test(leer(f))), []);
  assert.deepEqual(buscar(/<ion-button(?![^>]*data-volver)[^>]*>\s*<ion-icon[^>]*arrow-back/g), []);
});
