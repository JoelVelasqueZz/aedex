import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
const gateway = (archivo) => leer(`./src/environments/${archivo}`).match(/gateway: '([^']+)'/)[1];

test('npm run build apunta al servidor publicado, por HTTPS', () => {
  assert.equal(gateway('environment.prod.ts'), 'https://aedex.app');
});

test('build:usb conserva el gateway de la PC por el cable', () => {
  assert.equal(gateway('environment.usb.ts'), 'http://localhost:8080');
  assert.equal(JSON.parse(leer('./package.json')).scripts['build:usb'], 'ng build --configuration production,usb');
  const configs = JSON.parse(leer('./angular.json')).projects;
  const usb = Object.values(configs)[0].architect.build.configurations.usb.fileReplacements;
  assert.ok(usb.some((r) => r.with === 'src/environments/environment.usb.ts'));
});

test('el HTTP sin cifrar solo se abre compilando con -PaedexUsb', () => {
  const manifiesto = leer('./android/app/src/debug/AndroidManifest.xml');
  assert.match(manifiesto, /usesCleartextTraffic="\$\{cleartext\}"/);
  assert.doesNotMatch(manifiesto, /usesCleartextTraffic="true"/);
  assert.match(leer('./android/app/build.gradle'), /cleartext: project\.hasProperty\("aedexUsb"\)\.toString\(\)/);
  assert.doesNotMatch(leer('./android/app/src/main/AndroidManifest.xml'), /usesCleartextTraffic/);
});
