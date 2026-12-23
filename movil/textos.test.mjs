// Lo que la app nunca dice, mirado en el código fuente: cualquier texto nuevo que lo diga rompe esta prueba.
// (Los textos que la app compone con datos se revisan en src/app/ciudadano/textos.spec.ts.)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const SRC = new URL('./src/', import.meta.url);
const sinComentarios = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/<!--[\s\S]*?-->/g, '');

const PROHIBIDAS = [
  /\bbrotes?\b/i, /\bepidemias?\b/i, /inminente/i, /\bp[aá]nico\b/i, /sospechos[oa]s?/i, /autodiagn/i,
  /\btienes dengue\b/i, /\bemergencia sanitaria\b/i, /\bmortal(es)?\b/i,
];

const archivos = readdirSync(SRC, { recursive: true })
  .map((f) => String(f).replaceAll('\\', '/'))
  .filter((f) => /\.(ts|html)$/.test(f) && !f.endsWith('.spec.ts') && !f.startsWith('app/catalogo/'));

test('ningún texto de la app dice «brote», «epidemia», «inminente», «sospechoso» ni habla de autodiagnóstico', () => {
  const malos = archivos.flatMap((f) => {
    const texto = sinComentarios(readFileSync(new URL(f, SRC), 'utf8'));
    return PROHIBIDAS.filter((p) => p.test(texto)).map((p) => `${f}: ${p}`);
  });
  assert.deepEqual(malos, []);
});

test('la prueba sí detecta lo que prohíbe', () => {
  for (const frase of ['Brote inminente en tu cantón', 'Epidemia', 'Caso sospechoso', 'Haz tu autodiagnóstico']) {
    assert.ok(PROHIBIDAS.some((p) => p.test(frase)), frase);
  }
  assert.ok(!PROHIBIDAS.some((p) => p.test('semanas epidemiológicas')));
});

test('la persona siempre lee «ovitrampa», nunca «trampa» suelta', () => {
  // Texto de plantillas (entre > y <, o en un atributo) y frases entre comillas con más de una palabra
  const sueltas = [];
  for (const ruta of archivos) {
    const codigo = sinComentarios(readFileSync(new URL(ruta, SRC), 'utf8'));
    const frases = [...codigo.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    // Entre etiquetas todo es texto, también con paréntesis (menos las flechas y los tipos genéricos del código)
    for (const [, t] of codigo.matchAll(/>([^<>{}`;=]+)</g)) if (/(^|[\s(«])[Tt]rampas?(?![\w-])/.test(t)) sueltas.push(`${ruta}: ${t.trim().slice(0, 80)}`);
    for (const f of frases) {
      // Fuera de las plantillas de un componente entero y de las interpolaciones, que son código
      if (/<[a-z][\w-]*[\s>]/.test(f)) continue;
      const visible = f.replace(/\$?\{[^}]*\}+/g, '');
      if (/(^|\s)[Tt]rampas?([\s.,;:]|$)/.test(visible) && /\S\s+\S/.test(visible) && !/[(){}=]|=>/.test(visible)) sueltas.push(`${ruta}: ${visible.trim().slice(0, 80)}`);
    }
  }
  assert.deepEqual(sueltas, []);
});
