// El relieve del panel es un recorte de El Oro: se comprueba que está completo, que es de aquí y que se cita su origen.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const ruta = (r) => fileURLToPath(new URL(r, import.meta.url));
const ALTURAS = ruta('../public/relieve/alturas.bin');
const TERRITORIO = JSON.parse(readFileSync(ruta('../public/relieve/cantones.json'), 'utf8'));
const { relieve, atribucion, cantones } = TERRITORIO;

/** Alturas en metros, igual que `descifrar` en src/app/relieve/datos-relieve.ts. */
function alturas() {
  const planos = gunzipSync(readFileSync(ALTURAS));
  const { ancho, alto, pasoM } = relieve;
  const n = ancho * alto;
  assert.equal(planos.length, n * 2);
  const m = new Float32Array(n);
  for (let f = 0; f < alto; f++) {
    let v = 0;
    for (let c = 0; c < ancho; c++) {
      const i = f * ancho + c;
      v = (v + planos[i] + planos[n + i] * 256) & 0xffff;
      m[i] = v * pasoM;
    }
  }
  return m;
}

test('el recorte pesa menos de 1 MB', () => {
  assert.ok(statSync(ALTURAS).size < 1_000_000);
});

test('las alturas son las de El Oro: del mar a la sierra', () => {
  const m = alturas();
  const max = m.reduce((a, x) => Math.max(a, x), 0);
  assert.ok(max > 3000 && max < 4500, `máxima ${max}`);
  assert.ok(Math.abs(max - relieve.maximoM) < 2);
  const en = (lng, lat) => m[Math.round(((relieve.norte - lat) / (relieve.norte - relieve.sur)) * (relieve.alto - 1)) * relieve.ancho + Math.round(((lng - relieve.oeste) / (relieve.este - relieve.oeste)) * (relieve.ancho - 1))];
  assert.ok(en(-79.96, -3.26) < 30, 'Machala está al nivel del mar');
  assert.ok(en(-79.61, -3.69) > 900, 'Zaruma está en la sierra');
});

test('están los 14 cantones, dentro del recorte y con los nombres del panel', () => {
  const texto = readFileSync(ruta('../src/app/core/cantones.ts'), 'utf8');
  const panel = [...texto.matchAll(/canton\('([\w-]+)', '([^']+)'/g)].map(([, id, nombre]) => `${id} ${nombre}`);
  assert.equal(cantones.length, 14);
  assert.deepEqual(cantones.map((c) => `${c.id} ${c.nombre}`).sort(), panel.sort());
  for (const [lng, lat] of cantones.flatMap((c) => c.poligonos.flat(2))) {
    assert.ok(lng >= relieve.oeste && lng <= relieve.este && lat >= relieve.sur && lat <= relieve.norte);
  }
});

test('se cita el origen, en el archivo y en pantalla', () => {
  assert.match(atribucion.relieve, /Copernicus/i);
  assert.match(atribucion.cantones, /CONALI/);
  const enPantalla = readFileSync(ruta('../src/app/relieve/datos-relieve.ts'), 'utf8').match(/ATRIBUCION = '([^']+)'/)[1];
  for (const quien of ['Copernicus DEM', 'Ministerio de Gobierno', 'CONALI']) assert.ok(enPantalla.includes(quien));
});
