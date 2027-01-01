// Lectura y borrado en las bases locales, con las herramientas que ya traen los contenedores.
import { execFileSync } from 'node:child_process';

const URI = 'mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0';

export function mongo(codigo) {
  return execFileSync('docker', ['exec', 'mongo1', 'mongosh', '--quiet', URI, '--eval', `print(EJSON.stringify((() => { ${codigo} })()))`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
}

export function sql(base, consulta) {
  return execFileSync('docker', ['exec', '-e', `D=${base}`, '-e', `Q=${consulta}`, 'postgres', 'sh', '-c', 'psql -U "$POSTGRES_USER" -d "$D" -tAc "$Q"'], { encoding: 'utf8' }).trim();
}

/** Lo que puede crecer al grabar. Los trozos de GridFS se van con su archivo. */
export const COLECCIONES = {
  inspection_db: ['reportes_ciudadanos', 'inspecciones', 'auditoria', 'fs.files', 'fotos_reportes.files'],
  vectortrack_epi: ['conteos_huevos'],
  notification_db: ['alertas', 'positivas'],
};

/** { 'base/coleccion': [id en EJSON] } */
export function ids() {
  const todos = JSON.parse(mongo(`const r = {}; for (const [b, cs] of Object.entries(${JSON.stringify(COLECCIONES)}))
    for (const c of cs) r[b + '/' + c] = db.getSiblingDB(b).getCollection(c).find({}, { _id: 1 }).toArray().map((d) => EJSON.stringify(d._id));
    return r;`));
  return todos;
}

export const diferencia = (antes, despues) =>
  Object.fromEntries(Object.entries(despues).map(([c, l]) => [c, l.filter((i) => !antes[c].includes(i))]).filter(([, l]) => l.length));
