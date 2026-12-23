// Las respuestas de los plugins (la del GPS trae la ubicación exacta) no deben
// quedar en logcat. 'none' lo apaga también en los APK de depuración.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('Capacitor no escribe en el registro del teléfono', () => {
  const config = readFileSync(new URL('./capacitor.config.ts', import.meta.url), 'utf8');
  assert.match(config, /^\s*loggingBehavior: 'none',/m);
});

test('sin parpadeo al arrancar: un solo color en la pantalla de inicio, la ventana, la web y el primer pintado', () => {
  const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
  const color = leer('./capacitor.config.ts').match(/backgroundColor: '(#[0-9a-f]{6})'/i)?.[1].toLowerCase();
  assert.ok(color, 'falta backgroundColor');
  const res = './android/app/src/main/res/';
  for (const carpeta of ['values', 'values-night']) {
    assert.match(leer(`${res}${carpeta}/splash_colors.xml`).toLowerCase(), new RegExp(`name="splash_fondo">${color}<`), carpeta);
  }
  assert.match(leer(`${res}values/styles.xml`), /android:windowBackground">@color\/splash_fondo/);
  assert.match(leer('./src/theme/tokens.css'), new RegExp(`--arranque: ${color};`));
  assert.match(leer('./src/index.html'), /<app-root>\s*<div class="arranque"/);
});
