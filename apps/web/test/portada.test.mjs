// La portada del login lleva una copia fija de la geobase simulada (antes de entrar no hay sesión).
// Esta prueba avisa si la siembra cambia y la copia se queda atrás.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ruta = (r) => fileURLToPath(new URL(r, import.meta.url));
const SIEMBRA = ruta('../../../services/inspection-service/src/geolab/datos.ts');
const COPIA = ruta('../src/app/config/geobase-portada.ts');

/** Nombre, ovitrampas, focos y puntos del contorno de cada barrio, en el orden del archivo. */
function barrios(archivo) {
  const texto = readFileSync(archivo, 'utf8');
  return [...texto.matchAll(/nombre: '([^']+)'[^\n]*?ovitrampas: (\d+), focos: (\d+),\s*anillo: (\[\[[\s\S]*?\]\])/g)].map(
    ([, nombre, ovitrampas, focos, anillo]) => ({
      nombre: nombre.replace(' (simulado)', ''),
      ovitrampas: Number(ovitrampas),
      focos: Number(focos),
      anillo: [...anillo.matchAll(/\[(-?[\d.]+), (-?[\d.]+)\]/g)].map((m) => [Number(m[1]), Number(m[2])]),
    }),
  );
}

test('la portada coincide con la siembra', { skip: !existsSync(SIEMBRA) && 'sin el código de inspection-service' }, () => {
  const siembra = barrios(SIEMBRA);
  assert.equal(siembra.length, 5);
  assert.deepEqual(barrios(COPIA), siembra);
});
