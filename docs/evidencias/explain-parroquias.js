// Evidencia: consultas geográficas por parroquia con y sin índice 2dsphere. Solo lee inspection_db.
// Cómo ejecutarlo: docs/evidencias/README.md
const d = db.getSiblingDB('inspection_db');
const etapas = (p) => p ? [p.stage + (p.indexName ? `(${p.indexName})` : ''), ...etapas(p.inputStage), ...(p.inputStages || []).flatMap(etapas)] : [];
const fila = (que, cursor) => {
  const e = cursor.explain('executionStats');
  const w = e.queryPlanner.winningPlan;
  const s = e.executionStats;
  print(`| ${que} | ${etapas(w.queryPlan || w).join(' > ')} | ${s.nReturned} | ${s.totalKeysExamined} | ${s.totalDocsExamined} |`);
};
const parroquia = d.parroquias.findOne({ _id: '070150' });
const trampa = d.trampas.find({ parroquia_id: '070150' }).sort({ nombre: 1 }).limit(1).next();
const enPunto = { geometria: { $geoIntersects: { $geometry: trampa.ubicacion } } };
const dentro = { ubicacion: { $geoWithin: { $geometry: parroquia.geometria } } };
const NATURAL = { $natural: 1 };

print('# Parroquias: consultas geográficas con y sin índice\n');
print(`Límites **oficiales** (${parroquia.fuente}, ${parroquia.licencia}); ovitrampas y reportes **simulados** en su mayoría.`);
print(`Ejecutado el ${new Date().toISOString().slice(0, 10)} con MongoDB ${db.version()}. Generado por [\`explain-parroquias.js\`](explain-parroquias.js), que solo lee.\n`);
print(`\`parroquias\`: ${d.parroquias.countDocuments()} documentos. \`trampas\`: ${d.trampas.countDocuments()}. \`reportes_ciudadanos\`: ${d.reportes_ciudadanos.countDocuments()}.\n`);
print('| Consulta | Plan | Devueltos | Claves examinadas | Documentos examinados |\n|---|---|---|---|---|');
fila('Parroquia de una ovitrampa (`$geoIntersects`), con índice', d.parroquias.find(enPunto));
fila('La misma, sin índice', d.parroquias.find(enPunto).hint(NATURAL));
fila('Ovitrampas dentro de Machala, cabecera (`$geoWithin`), con índice', d.trampas.find(dentro));
fila('La misma, sin índice', d.trampas.find(dentro).hint(NATURAL));
fila('Reportes dentro de Machala, cabecera (`$geoWithin`), con índice', d.reportes_ciudadanos.find(dentro));
fila('La misma, sin índice', d.reportes_ciudadanos.find(dentro).hint(NATURAL));
fila('Ovitrampas de Machala por `parroquia_id` (filtro diario)', d.trampas.find({ parroquia_id: '070150' }));
const cae = d.parroquias.find(enPunto, { nombre: 1, canton: 1 }).toArray();
print(`\nLa ovitrampa \`${trampa.nombre}\` cae en ${cae.length} parroquia: ${cae.map((p) => `${p.nombre} (${p.canton}, ${p._id})`).join(', ')}; en \`trampas\` está guardada \`${trampa.parroquia_id}\`.\n`);
print("«Sin índice» fuerza el recorrido completo con `hint({ $natural: 1 })`; no se borra ningún índice.\n");
print('```javascript');
print("const punto = { type: 'Point', coordinates: [-79.959487, -3.258855] };");
print("db.parroquias.find({ geometria: { $geoIntersects: { $geometry: punto } } }, { nombre: 1, canton: 1 });\n");
print("const machala = db.parroquias.findOne({ _id: '070150' });");
print("db.trampas.find({ ubicacion: { $geoWithin: { $geometry: machala.geometria } } });");
print('```');
