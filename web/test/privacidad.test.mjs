// El aviso de privacidad es el mismo en el panel y en la app, y siempre dice con quién hablar.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const leer = (ruta) => readFileSync(new URL(`../../${ruta}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const web = leer('web/src/app/features/privacidad/privacidad.textos.ts');

test('la app y el panel muestran exactamente el mismo aviso', () => {
  assert.equal(leer('movil/src/app/cuenta/privacidad.textos.ts'), web);
});

test('el contacto y la fecha de docs/PRIVACIDAD.md son los del aviso', () => {
  const doc = leer('docs/PRIVACIDAD.md');
  for (const nombre of ['VIGENCIA', 'CONTACTO']) {
    const valor = web.match(new RegExp(`${nombre} = '([^']+)'`))[1];
    assert.ok(doc.includes(valor), `docs/PRIVACIDAD.md no dice ${valor}`);
  }
});
