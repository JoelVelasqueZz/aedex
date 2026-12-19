// Las respuestas de los plugins (la del GPS trae la ubicación exacta) no deben
// quedar en logcat. 'none' lo apaga también en los APK de depuración.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('Capacitor no escribe en el registro del teléfono', () => {
  const config = readFileSync(new URL('./capacitor.config.ts', import.meta.url), 'utf8');
  assert.match(config, /^\s*loggingBehavior: 'none',/m);
});
