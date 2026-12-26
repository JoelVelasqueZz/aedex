// La app publicada en el navegador abre sin señal, y nada de eso entra en la APK.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
const build = Object.values(JSON.parse(leer('./angular.json')).projects)[0].architect.build;

test('la APK se arma desde www, sin service worker', () => {
  assert.equal(build.options.outputPath.base, 'www');
  assert.match(leer('./capacitor.config.ts'), /webDir: 'www'/);
  for (const nombre of ['production', 'usb']) assert.equal(build.configurations[nombre].serviceWorker, undefined, nombre);
  assert.ok(!build.options.assets.some((a) => a.input === 'pwa'));
});

test('la web se compila aparte, con todo lo de producción', () => {
  const web = build.configurations.web;
  assert.equal(web.outputPath.base, 'dist/web');
  assert.equal(web.serviceWorker, 'ngsw-config.json');
  for (const r of build.configurations.production.fileReplacements) {
    assert.ok(web.fileReplacements.some((w) => w.with === r.with), r.with);
  }
  assert.ok(web.fileReplacements.some((w) => w.with === 'src/app/pwa.web.ts'));
  assert.equal(JSON.parse(leer('./package.json')).scripts['build:web'], 'ng build --configuration production,web');
});

test('el service worker nunca guarda /api', () => {
  const ngsw = JSON.parse(leer('./ngsw-config.json'));
  assert.equal(ngsw.dataGroups, undefined);
  assert.ok(ngsw.navigationUrls.includes('!/api/**'));
});

test('sw.js deja pasar de largo /api y lo de otros sitios', () => {
  let oyente;
  const importados = [];
  vm.runInNewContext(leer('./pwa/sw.js'), {
    URL,
    self: { location: { origin: 'https://app.ejemplo' }, addEventListener: (_tipo, f) => (oyente = f) },
    importScripts: (r) => importados.push(r),
  });
  const lohace = (url) => {
    let parado = false;
    oyente({ request: { url }, stopImmediatePropagation: () => (parado = true) });
    return parado;
  };
  assert.equal(lohace('https://app.ejemplo/api/reportes'), true);
  assert.equal(lohace('https://accounts.google.com/gsi/client'), true);
  assert.equal(lohace('https://app.ejemplo/chunk-1.js'), false);
  assert.equal(lohace('https://app.ejemplo/reportar'), false);
  assert.deepEqual(importados, ['./ngsw-worker.js']);
});

test('se puede añadir a la pantalla de inicio', () => {
  const m = JSON.parse(leer('./pwa/manifest.webmanifest'));
  assert.equal(m.display, 'standalone');
  for (const i of m.icons) assert.ok(existsSync(new URL(`./pwa/${i.src}`, import.meta.url)), i.src);
  const html = leer('./src/index.html');
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest"/);
  assert.match(html, /<link rel="apple-touch-icon" href="iconos\/apple-touch-icon\.png"/);
  assert.ok(existsSync(new URL('./pwa/iconos/apple-touch-icon.png', import.meta.url)));
});

test('la política de contenido deja pasar el script de index.html y ninguno más en línea', () => {
  const [, script] = leer('./src/index.html').replaceAll('\r\n', '\n').match(/<script>([\s\S]*?)<\/script>/);
  const huella = createHash('sha256').update(script).digest('base64');
  const nginx = leer('./nginx.conf.template');
  assert.ok(nginx.includes(`'sha256-${huella}'`), `falta 'sha256-${huella}' en nginx.conf.template`);
  assert.doesNotMatch(nginx.match(/script-src[^;]*/)[0], /unsafe/);
});
