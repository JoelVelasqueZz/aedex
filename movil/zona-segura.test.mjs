// Android 15+ dibuja la app de borde a borde: el margen de la barra de estado, la de gestos y los
// recortes lo deja la app. Este archivo comprueba que ese margen está en un solo sitio.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const global = leer('./src/global.scss');
const raiz = leer('./src/app/app.component.scss');
const indice = leer('./src/index.html');

const regla = (css, selector) => {
  const inicio = css.indexOf(`${selector} {`);
  assert.ok(inicio >= 0, `falta la regla «${selector}»`);
  return css.slice(css.indexOf('{', inicio) + 1, css.indexOf('}', inicio));
};

test('la pantalla se extiende bajo las barras del sistema (viewport-fit=cover)', () => {
  assert.match(indice, /viewport-fit=cover/);
});

test('ion-app deja el margen seguro de arriba y de los lados', () => {
  const ionApp = regla(global, 'ion-app');
  assert.match(ionApp, /padding-top:\s*calc\(var\(--ion-safe-area-top/);
  assert.match(ionApp, /padding-left:\s*calc\(var\(--ion-safe-area-left/);
  assert.match(ionApp, /padding-right:\s*calc\(var\(--ion-safe-area-right/);
  assert.match(ionApp, /box-sizing:\s*border-box/);
});

test('las páginas no suman otra vez el margen: la salida de rutas lo pone a 0', () => {
  const salida = regla(raiz, 'ion-router-outlet');
  for (const lado of ['top', 'left', 'right', 'bottom']) {
    assert.match(salida, new RegExp(`--ion-safe-area-${lado}:\\s*0px`), `falta --ion-safe-area-${lado}: 0px`);
  }
});

test('la franja de arriba toma el color de la barra de título en las pantallas que la tienen', () => {
  assert.match(global, /ion-app:has\(\.ion-page:not\(\.ion-page-hidden\) > ion-header\)\s*\{\s*background:\s*var\(--superficie\)/);
});

test('el pie conserva el margen de la barra de gestos', () => {
  const pie = readFileSync(new URL('./src/app/componentes/pie-demo.ts', import.meta.url), 'utf8');
  assert.match(pie, /var\(--ion-safe-area-bottom/);
});
