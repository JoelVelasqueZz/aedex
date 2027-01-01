// Enseña lo que creó capturar.mjs y, con SI, borra solo esos registros.
// Uso, desde la raíz: node scripts/gif/limpiar.mjs [SI]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { mongo } from './datos.mjs';

const archivo = resolve(import.meta.dirname, 'salida/registro.json');
if (!existsSync(archivo)) {
  console.log('No hay nada anotado que borrar');
  process.exit();
}
const registro = JSON.parse(readFileSync(archivo, 'utf8'));
const CAMPOS = ['accion', 'tipo', 'tipo_criadero', 'estado', 'filename', 'huevos', 'creado_en', 'timestamp', 'uploadDate', 'creada_en', 'ocurrida_en', 'lote'];
const LISTA = `const lista = Object.entries(${JSON.stringify(registro)}).map(([c, ids]) => { const [b, n] = c.split('/'); return [c, db.getSiblingDB(b).getCollection(n), ids.map((i) => EJSON.parse(i))]; });`;

const hay = JSON.parse(mongo(`${LISTA}
  return lista.map(([c, col, ids]) => [c, col.find({ _id: { $in: ids } }).toArray().map((d) => [String(d._id), ...${JSON.stringify(CAMPOS)}.filter((k) => d[k] !== undefined).map((k) => k + '=' + (d[k] instanceof Date ? d[k].toISOString() : d[k]))])]);`));
for (const [coleccion, filas] of hay) {
  console.log(`\n${coleccion}: ${filas.length}`);
  for (const f of filas) console.log(`  ${f.join('  ')}`);
}
// Lo sembrado lleva lote: si apareciera aquí, el registro estaría mal
if (hay.some(([, filas]) => filas.some((f) => f.some((x) => x.startsWith('lote='))))) throw new Error('Hay registros de la siembra en la lista: no se borra nada');

if (process.argv[2] !== 'SI') {
  console.log('\nNo se ha borrado nada. Para borrar esta lista: node scripts/gif/limpiar.mjs SI');
  process.exit();
}

const borrados = JSON.parse(mongo(`${LISTA}
  return lista.map(([c, col, ids]) => {
    if (c.endsWith('.files')) col.getDB().getCollection(col.getName().replace('.files', '.chunks')).deleteMany({ files_id: { $in: ids } });
    return [c, col.deleteMany({ _id: { $in: ids } }).deletedCount];
  });`));
for (const [c, n] of borrados) console.log(`borrados ${n} de ${c}`);

// Derivados: los servicios los rehacen desde MongoDB al leerlos
for (const patron of ['activas:*', 'visitadas:*', 'activos:ciudadanos:*', 'ranking:ipo:*', 'cache:indicadores:*', 'cache:publico:*']) {
  execFileSync('docker', ['exec', '-e', `P=${patron}`, 'redis', 'sh', '-c', 'redis-cli --scan --pattern "$P" | xargs -r redis-cli unlink'], { stdio: 'ignore' });
}
renameSync(archivo, archivo.replace('.json', '-borrado.json'));
