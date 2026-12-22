import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const manifiesto = readFileSync(new URL('./android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');

test('la actividad queda fija en vertical (el diseño adaptable es de la Fase B)', () => {
  const actividad = manifiesto.match(/<activity[\s\S]*?>/)?.[0] ?? '';
  assert.match(actividad, /android:screenOrientation="portrait"/);
});

test('no se declara el permiso de alarma exacta: se quita a propósito', () => {
  assert.match(manifiesto, /SCHEDULE_EXACT_ALARM"\s+tools:node="remove"/);
});

test('los avisos locales se programan como inexactos (si no, el plugin abre «Alarmas y recordatorios»)', () => {
  for (const f of ['src/app/ciudadano/recordatorio.ts', 'src/app/ruta/aviso-sin-lectura.ts']) {
    assert.match(readFileSync(new URL(`./${f}`, import.meta.url), 'utf8'), /isExactNotification:\s*false/, f);
  }
});
