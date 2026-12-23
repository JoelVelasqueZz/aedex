// Reglas del sistema de diseño: contraste AA de los tokens y restricciones de estilo.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const tokens = readFileSync(`${SRC}tokens.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const bloque = (selector) => {
  const inicio = tokens.indexOf(`${selector} {`);
  assert.ok(inicio >= 0, `falta el bloque ${selector}`);
  const cuerpo = tokens.slice(tokens.indexOf('{', inicio) + 1, tokens.indexOf('}', inicio));
  return Object.fromEntries([...cuerpo.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};
const claro = bloque(':root');
const TEMAS = { claro, oscuro: { ...claro, ...bloque(':root.oscuro') } };

/** [r, g, b, a] de #rrggbb, rgb(r g b / a) o var(--otro). */
const color = (tema, nombre) => {
  const v = tema[nombre];
  assert.ok(v, `falta el token --${nombre}`);
  const alias = v.match(/^var\(--([\w-]+)\)$/);
  if (alias) return color(tema, alias[1]);
  if (v.startsWith('#')) return [...[1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)), 1];
  const m = v.match(/^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/);
  assert.ok(m, `--${nombre}: formato no admitido (${v})`);
  return m.slice(1).map(Number);
};
const sobre = ([r, g, b, a], fondo) => [r, g, b].map((v, i) => v * a + fondo[i] * (1 - a));
const luz = (c) =>
  c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const contraste = (a, b) => {
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

/** Fondos donde va texto. El vidrio se compone sobre el peor caso: una tesela blanca o negra. */
const fondos = (t) => ({
  fondo: sobre(color(t, 'fondo'), [0, 0, 0]),
  superficie: sobre(color(t, 'superficie'), [0, 0, 0]),
  'vidrio sobre blanco': sobre(color(t, 'vidrio'), [255, 255, 255]),
  'vidrio sobre negro': sobre(color(t, 'vidrio'), [0, 0, 0]),
});

const SEVERIDADES = ['critica', 'alta', 'media', 'baja'];
const TEXTOS = ['texto', 'titulo', 'suave', 'acento-texto', 'peligro-texto'];
const PARES = [
  ['sobre-acento', 'acento'],
  ['aviso-texto', 'aviso-fondo'],
  ['ok-texto', 'ok-fondo'],
  ['peligro-texto', 'peligro-fondo'],
  ['acento-texto', 'acento-fondo'],
  ['texto', 'acento-fondo'],
  ...SEVERIDADES.map((s) => [`sev-${s}-texto`, `sev-${s}-fondo`]),
];

for (const [nombre, tema] of Object.entries(TEMAS)) {
  test(`tema ${nombre}: el texto llega a 4,5:1`, () => {
    const fallos = [];
    const comprobar = (frente, fondo, rgb) => {
      const r = contraste(sobre(color(tema, frente), rgb), rgb);
      if (r < 4.5) fallos.push(`--${frente} sobre ${fondo}: ${r.toFixed(2)}`);
    };
    for (const [fondo, rgb] of Object.entries(fondos(tema))) TEXTOS.forEach((t) => comprobar(t, fondo, rgb));
    for (const [frente, fondo] of PARES) comprobar(frente, fondo, color(tema, fondo).slice(0, 3));
    assert.deepEqual(fallos, []);
  });

  test(`tema ${nombre}: bordes de control, foco y marcas llegan a 3:1`, () => {
    const fallos = [];
    const comprobar = (frente, fondo, rgb) => {
      const r = contraste(sobre(color(tema, frente), rgb), rgb);
      if (r < 3) fallos.push(`--${frente} sobre ${fondo}: ${r.toFixed(2)}`);
    };
    for (const [fondo, rgb] of Object.entries(fondos(tema))) {
      ['borde-control', 'acento-texto'].forEach((t) => comprobar(t, fondo, rgb));
    }
    for (const s of SEVERIDADES) {
      comprobar(`sev-${s}`, `sev-${s}-fondo`, color(tema, `sev-${s}-fondo`).slice(0, 3));
      comprobar(`sev-${s}`, 'superficie', color(tema, 'superficie').slice(0, 3));
    }
    assert.deepEqual(fallos, []);
  });
}

// El secundario oscuro debe leerse bien (~6:1) sin confundirse con el texto principal
test('tema oscuro: el secundario ronda 6:1 como mínimo y se distingue del texto', () => {
  const t = TEMAS.oscuro;
  for (const [fondo, rgb] of Object.entries(fondos(t))) {
    const r = contraste(sobre(color(t, 'suave'), rgb), rgb);
    assert.ok(r >= 5.8, `--suave sobre ${fondo}: ${r.toFixed(2)}`);
  }
  assert.ok(contraste(color(t, 'texto').slice(0, 3), color(t, 'suave').slice(0, 3)) >= 1.5);
});

const archivos = readdirSync(SRC, { recursive: true })
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => /\.(scss|css|ts|html)$/.test(f) && !f.endsWith('.spec.ts') && f !== 'tokens.css');
const buscar = (regla) =>
  archivos.flatMap((f) => [...readFileSync(SRC + f, 'utf8').matchAll(regla)].map((m) => `${f}: ${m[0].trim()}`));

test('radios: solo los dos tokens (o círculos)', () => {
  const malos = buscar(/(?<![-\w])border(-[a-z]+)*-radius:[^;}\n]+/g).filter(
    (linea) => !/radius:( (var\(--radio-[sl]\)|50%|0))+\s*$/.test(linea),
  );
  assert.deepEqual(malos, []);
});

test('colores: solo en tokens.css', () => {
  assert.deepEqual(buscar(/(?<![&\w])#[0-9a-fA-F]{3,8}(?![-\w])|\b(rgb|hsl)a?\(/g), []);
});

test('la transición entre pantallas no congela el menú: lo que se anima no recibe clics', () => {
  const estilos = readFileSync(`${SRC}styles.scss`, 'utf8');
  assert.match(estilos, /:root \{ view-transition-name: none; \}/);
  assert.doesNotMatch(readFileSync(`${SRC}app/shell/shell.scss`, 'utf8'), /view-transition-name/);
});

test('sin degradados', () => {
  assert.deepEqual(buscar(/(linear|radial|conic)-gradient/g), []);
});

test('sin emoji', () => {
  assert.deepEqual(buscar(/(?![©®™])\p{Extended_Pictographic}/gu), []);
});

/** Solo CSS: hojas de estilo y bloques `styles:` de los componentes. */
const css = archivos.flatMap((f) => {
  const s = readFileSync(SRC + f, 'utf8').replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '');
  if (!f.endsWith('.ts')) return f.endsWith('.html') ? [] : [[f, s]];
  return [...s.matchAll(/styles:\s*`([^`]*)`/g)].map((m) => [f, m[1]]);
});
const declaraciones = (propiedades) => {
  const regla = new RegExp(`(?<![-\\w])(${propiedades})\\s*:\\s*([^;}]+)`, 'g');
  return css.flatMap(([f, s]) => [...s.matchAll(regla)].map((m) => ({ f, prop: m[1], valor: m[2].trim() })));
};
const malas = (lista, valido) => lista.filter((d) => !valido(d.valor)).map((d) => `${d.f}: ${d.prop}: ${d.valor}`);

test('letra: solo los tamaños de la escala', () => {
  assert.deepEqual(malas(declaraciones('font-size'), (v) => /^var\(--letra-[\w-]+\)$|^inherit$/.test(v)), []);
  assert.deepEqual(malas(declaraciones('font'), (v) => v === 'inherit' || /var\(--letra-[\w-]+\)/.test(v)), []);
});

test('espacios: margin, padding y gap solo con la escala', () => {
  const lados = '(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?';
  const lista = declaraciones(`(?:margin|padding)${lados}|(?:row-|column-)?gap`);
  const valido = (v) =>
    v
      .replace(/!important/, '')
      .replace(/calc\((?:[\s\d.*+\-/]|var\(--[\w-]+\))+\)/g, '0')
      .trim()
      .split(/\s+/)
      .every((x) => /^(0|auto|var\(--espacio-[1-9]\))$/.test(x));
  assert.deepEqual(malas(lista, valido), []);
});
