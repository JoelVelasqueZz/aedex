// Compara lo que corre en cada contenedor con la imagen compilada desde la carpeta actual (aedex-main-<servicio>).
// Uso: node scripts/gif/comprobar.mjs            (las imágenes se construyen como dice README.md)
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { inflateRawSync } from 'node:zlib';

// Lo que sale de compilar cada servicio; las dependencias quedan fijadas por los lock
const NODE = ['/app/dist', '/app/package.json'];
const WEB = ['/usr/share/nginx/html', '/etc/nginx/templates'];
export const SERVICIOS = {
  'api-gateway': NODE,
  'auth-service': ['/app/auth-service.jar'],
  'tag-service': NODE,
  'inspection-service': [...NODE, '/app/datos'],
  'notification-service': NODE,
  'epi-service': ['/app/epi-service.jar'],
  'datos-service': ['/usr/local/bin/datos-service', '/app/config', '/app/datos'],
  'ml-service': ['/srv/app', '/srv/requirements.txt'],
  'panel-web': WEB,
  'app-web': WEB,
};

const ejecutar = promisify(execFile);
const docker = async (...a) => (await ejecutar('docker', a)).stdout.trim();

/** Entradas de un .jar (un zip), sin las fechas: nombre y contenido. */
function* jar(datos) {
  let fin = datos.length - 22;
  while (datos.readUInt32LE(fin) !== 0x06054b50) fin--;
  let p = datos.readUInt32LE(fin + 16);
  for (let n = datos.readUInt16LE(fin + 10); n > 0; n--) {
    const [metodo, tam, nombre, extra, comentario, local] = [10, 20, 28, 30, 32, 42].map((d, i) =>
      i === 1 || i === 5 ? datos.readUInt32LE(p + d) : datos.readUInt16LE(p + d));
    const ruta = datos.toString('utf8', p + 46, p + 46 + nombre);
    const inicio = local + 30 + datos.readUInt16LE(local + 26) + datos.readUInt16LE(local + 28);
    const crudo = datos.subarray(inicio, inicio + tam);
    // Los jar de dependencias no cambian; Maven anota en build.properties la hora de compilación
    if (!ruta.endsWith('/') && !ruta.endsWith('build-info.properties') && !ruta.endsWith('pom.properties')) {
      yield [ruta, metodo === 8 ? inflateRawSync(crudo) : crudo];
    }
    p += 46 + nombre + extra + comentario;
  }
}

function huellas(carpeta) {
  const salida = new Map();
  const anotar = (ruta, datos) => {
    // Los finales de línea dependen de cómo se copió el repositorio, no del código
    let texto = datos.toString('latin1').replaceAll('\r\n', '\n').replaceAll('\\r\\n', '\\n');
    if (ruta.endsWith('ngsw.json')) texto = texto.replace(/"timestamp":\s*\d+,?/, '');
    salida.set(ruta, createHash('sha256').update(texto, 'latin1').digest('hex'));
  };
  const recorrer = (actual) => {
    if (statSync(actual).isDirectory()) return readdirSync(actual).forEach((n) => recorrer(join(actual, n)));
    const ruta = relative(carpeta, actual).replaceAll('\\', '/');
    if (/__pycache__|\.map$|\.pyc$/.test(ruta)) return;
    if (ruta.endsWith('.jar')) for (const [n, d] of jar(readFileSync(actual))) anotar(`${ruta}!${n}`, d);
    else anotar(ruta, readFileSync(actual));
  };
  recorrer(carpeta);
  return salida;
}

async function copiar(origen, rutas, destino) {
  for (const [i, ruta] of rutas.entries()) await docker('cp', `${origen}:${ruta}`, join(destino, `${i}-${basename(ruta)}`));
  return huellas(destino);
}

async function compararUno(s) {
  const temporal = mkdtempSync(join(tmpdir(), 'aedex-'));
  const molde = await docker('create', `aedex-main-${s}:latest`);
  try {
    const nuevo = await copiar(molde, SERVICIOS[s], mkdtempSync(join(temporal, 'imagen-')));
    const actual = await copiar(s, SERVICIOS[s], mkdtempSync(join(temporal, 'contenedor-')));
    return [...new Set([...nuevo.keys(), ...actual.keys()])].filter((r) => nuevo.get(r) !== actual.get(r));
  } finally {
    await docker('rm', molde);
    rmSync(temporal, { recursive: true, force: true });
  }
}

/** { servicio: [archivos distintos] }. Vacío en un servicio: corre lo mismo que se compiló. Van de tres en tres. */
export async function comparar(nombres = Object.keys(SERVICIOS)) {
  const resultado = {};
  const cola = [...nombres];
  await Promise.all([1, 2, 3].map(async () => {
    for (let s; (s = cola.shift()); ) resultado[s] = await compararUno(s);
  }));
  return resultado;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const distintos = Object.entries(await comparar()).map(([s, r]) => {
    console.log(`${r.length ? 'DISTINTO' : 'igual   '} ${s}${r.length ? ` (${r.length}: ${r.slice(0, 4).join(', ')}…)` : ''}`);
    return r.length;
  });
  process.exitCode = distintos.some(Boolean) ? 1 : 0;
}
