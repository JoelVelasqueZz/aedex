// public/tema-inicial.js aplica la apariencia antes del primer pintado.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const guion = readFileSync(new URL('../public/tema-inicial.js', import.meta.url), 'utf8');

function arrancar(guardado, sistemaOscuro = false) {
  const clases = new Set();
  runInNewContext(guion, {
    localStorage: { getItem: (k) => guardado[k] ?? null },
    window: { matchMedia: () => ({ matches: sistemaOscuro }) },
    document: { documentElement: { classList: { toggle: (c, si) => (si ? clases.add(c) : clases.delete(c)) } } },
  });
  return [...clases].sort();
}

test('sin nada guardado sigue al sistema', () => {
  assert.deepEqual(arrancar({}), []);
  assert.deepEqual(arrancar({}, true), ['oscuro']);
});

test('aplica tema, texto, densidad y animaciones guardados', () => {
  const preferencias = JSON.stringify({ texto: 'grande', densidad: 'compacta', sinAnimaciones: true });
  assert.deepEqual(arrancar({ 'vt-panel-tema': 'oscuro', 'vt-panel-preferencias': preferencias }), ['compacta', 'oscuro', 'sin-animaciones', 'texto-grande']);
});

test('unas preferencias ilegibles no rompen el arranque', () => {
  assert.deepEqual(arrancar({ 'vt-panel-preferencias': '{' }), []);
});

test('la versión de Ajustes coincide con package.json', () => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(readFileSync(new URL('../src/app/features/ajustes/ajustes.ts', import.meta.url), 'utf8').includes(`const VERSION = '${version}';`));
});
