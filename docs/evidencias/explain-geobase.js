// Evidencia de la geobase: explain("executionStats") sin indices y con indices.
// Lee vectortrack_geolab (datos SIMULADOS, sembrados por inspection-service) y trabaja
// sobre una copia en `evidencias_geolab`, que se borra al final. La salida es Markdown.
// Ver docs/evidencias/README.md.

const ORIGEN = "vectortrack_geolab";
const TEMPORAL = "evidencias_geolab";
const CAPAS = ["barrios", "viviendas", "ovitrampas", "focos"];
const RADIO_TIERRA_M = 6378100;

// Unico punto del script que borra una base: solo admite la temporal.
function borrarTemporal(base) {
  const nombre = base.getName();
  if (nombre !== "evidencias_geolab" || nombre === "vectortrack_geolab" || nombre === "inspection_db") {
    throw new Error(`Abortado: no se borra la base "${nombre}"`);
  }
  base.dropDatabase();
}

const origen = db.getSiblingDB(ORIGEN);
const d = db.getSiblingDB(TEMPORAL);
if (origen.viviendas.countDocuments() === 0) {
  throw new Error(`No hay datos en ${ORIGEN}: sembrar primero (ver docs/evidencias/README.md)`);
}

borrarTemporal(d);
// $out copia solo documentos: la copia nace sin indices secundarios ni validador
for (const c of CAPAS) origen.getCollection(c).aggregate([{ $out: { db: TEMPORAL, coll: c } }]);

// Copia ampliada (x100, desplazada unos metros) para que los tiempos se puedan medir
let semilla = 42;
const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
const viviendas = d.viviendas.find().sort({ _id: 1 }).toArray();
for (let i = 0; i < 100; i++) {
  d.viviendas_escala.insertMany(viviendas.map((v) => ({
    _id: `${v._id}-x${i}`,
    barrio_id: v.barrio_id,
    ubicacion: { type: "Point", coordinates: v.ubicacion.coordinates.map((x) => x + (azar() - 0.5) * 0.001) },
    source: "SIMULADO",
  })));
}

const punto = [-79.958, -3.258];
const geo = { type: "Point", coordinates: punto };
const barrio = d.barrios.findOne({ _id: "barrio-01" });
const foco = d.focos.findOne({ _id: "foco-01" });
const circulo = (centro, m) => ({ $geoWithin: { $centerSphere: [centro, m / RADIO_TIERRA_M] } });
const enBarrio = { ubicacion: { $geoWithin: { $geometry: barrio.geometria } } };
const cercanas = (coll, centro, extra) => [
  { $geoNear: { near: { type: "Point", coordinates: centro }, distanceField: "distancia_m", spherical: true, ...extra } },
];
const unir = (from) => ({ $lookup: { from, localField: "_id", foreignField: "barrio_id", as: from } });
const densidad = [
  unir("focos"),
  unir("viviendas"),
  { $project: { _id: 0, barrio_id: "$_id", nombre: 1, area_km2: 1, focos: { $size: "$focos" },
    viviendas: { $size: "$viviendas" }, huevos: { $sum: "$focos.huevos" } } },
  { $addFields: { focos_por_km2: { $round: [{ $divide: ["$focos", "$area_km2"] }, 3] } } },
  { $sort: { focos_por_km2: -1, barrio_id: 1 } },
];

const x = "executionStats";
const consultas = [
  ["Ovitrampas cercanas (`$near`, 500 m)", "ovitrampas `{ubicacion:'2dsphere'}`",
    () => d.ovitrampas.find({ ubicacion: { $near: { $geometry: geo, $maxDistance: 500 } } }).explain(x)],
  ["5 ovitrampas más cercanas (`$geoNear`)", "ovitrampas `{ubicacion:'2dsphere'}`",
    () => d.ovitrampas.explain(x).aggregate([...cercanas("ovitrampas", punto), { $limit: 5 }])],
  ["Viviendas a 200 m de un foco (`$geoNear`)", "viviendas `{ubicacion:'2dsphere'}`",
    () => d.viviendas.explain(x).aggregate(cercanas("viviendas", foco.ubicacion.coordinates, { maxDistance: 200 }))],
  ["Viviendas en un barrio (`$geoWithin` polígono)", "viviendas `{ubicacion:'2dsphere'}`",
    () => d.viviendas.find(enBarrio).explain(x)],
  ["Viviendas en un círculo de 200 m (`$centerSphere`)", "viviendas `{ubicacion:'2dsphere'}`",
    () => d.viviendas.find({ ubicacion: circulo(punto, 200) }).explain(x)],
  ["Barrio que contiene un punto (`$geoIntersects`)", "barrios `{geometria:'2dsphere'}`",
    () => d.barrios.find({ geometria: { $geoIntersects: { $geometry: geo } } }).explain(x)],
  ["Focos a 500 m de un punto (`$centerSphere`)", "focos `{ubicacion:'2dsphere'}`",
    () => d.focos.find({ ubicacion: circulo(punto, 500) }).explain(x)],
  ["Viviendas de un barrio por `barrio_id`", "viviendas `{barrio_id:1}`",
    () => d.viviendas.find({ barrio_id: "barrio-01" }).explain(x)],
  ["Densidad de focos por barrio (`$lookup`)", "focos y viviendas `{barrio_id:1}`",
    () => d.barrios.explain(x).aggregate(densidad)],
  ["x100: viviendas en un barrio", "viviendas_escala `{ubicacion:'2dsphere'}`",
    () => d.viviendas_escala.find(enBarrio).explain(x)],
  ["x100: viviendas en un círculo de 200 m", "viviendas_escala `{ubicacion:'2dsphere'}`",
    () => d.viviendas_escala.find({ ubicacion: circulo(punto, 200) }).explain(x)],
];

function etapas(plan) {
  if (!plan) return [];
  if (plan.queryPlan) return etapas(plan.queryPlan);
  const propia = plan.strategy ? `${plan.stage}(${plan.strategy})` : plan.stage;
  return [propia, ...etapas(plan.inputStage), ...(plan.inputStages || []).flatMap(etapas)];
}

function leer(e) {
  const primera = e.stages && e.stages[0];
  const base = primera ? primera.$cursor || primera.$geoNearCursor : e;
  const s = base.executionStats;
  const r = {
    plan: etapas(base.queryPlanner.winningPlan),
    // En un pipeline cuenta lo que sale de la ultima etapa (despues de $limit)
    devueltos: Number(primera ? e.stages[e.stages.length - 1].nReturned : s.nReturned),
    docs: Number(s.totalDocsExamined),
    claves: Number(s.totalKeysExamined),
    ms: Number(s.executionTimeMillis),
  };
  // Motor clasico: cada $lookup informa aparte lo que examino en la otra coleccion
  for (const etapa of (e.stages || []).filter((t) => t.$lookup)) {
    r.plan.push(`$lookup ${etapa.$lookup.from}: ${etapa.indexesUsed?.length ? "IXSCAN" : "COLLSCAN"}`);
    r.docs += Number(etapa.totalDocsExamined);
    r.claves += Number(etapa.totalKeysExamined);
    r.ms = Math.max(r.ms, Number(etapa.executionTimeMillisEstimate));
  }
  return r;
}

// Mediana de 5 ejecuciones; sin indice, $near y $geoNear fallan y se registra el error.
// Bucles explicitos: mongosh no captura excepciones lanzadas dentro de Array.from o map.
function medirTodas() {
  const resultados = [];
  for (const [, , consulta] of consultas) {
    try {
      const corridas = [];
      for (let i = 0; i < 5; i++) corridas.push(leer(consulta()));
      resultados.push(corridas.sort((a, b) => a.ms - b.ms)[2]);
    } catch (e) {
      resultados.push({ error: e.codeName || e.message });
    }
  }
  return resultados;
}

const antes = medirTodas();

// Los mismos indices que crea inspection-service, leidos de las colecciones reales
for (const c of CAPAS) {
  for (const i of origen.getCollection(c).getIndexes().filter((i) => i.name !== "_id_")) {
    d.getCollection(c).createIndex(i.key);
  }
}
d.viviendas_escala.createIndex({ ubicacion: "2dsphere" });

const despues = medirTodas();

// $geoNear repite "FETCH < IXSCAN" una vez por cada anillo que va ampliando
const resumir = (plan) => plan.join(" < ").replace(/( < FETCH < IXSCAN){2,}/, " < FETCH < IXSCAN (por anillos)");

print("# Geobase: consultas geográficas con y sin índice");
print("");
print(`Datos **SIMULADOS** (barrios aproximados dibujados a mano; no son límites oficiales): ${d.barrios.countDocuments()} barrios, ` +
  `${viviendas.length} viviendas, ${d.ovitrampas.countDocuments()} ovitrampas y ${d.focos.countDocuments()} focos, ` +
  `más una copia ampliada de ${d.viviendas_escala.countDocuments()} viviendas.`);
print(`Ejecutado el ${new Date().toISOString().slice(0, 10)} con MongoDB ${db.version()}. ` +
  "Generado por [`explain-geobase.js`](explain-geobase.js); los tiempos son la mediana de 5 corridas y dependen del equipo.");
print("");
print("## Comparativa");
print("");
print("| Consulta | Índice | Momento | Plan | Devueltos | Docs examinados | Claves examinadas | ms |");
print("|---|---|---|---|---|---|---|---|");
consultas.forEach(([nombre, indice], i) => {
  for (const [momento, m] of [["sin índice", antes[i]], ["con índice", despues[i]]]) {
    print(m.error
      ? `| ${nombre} | ${indice} | ${momento} | no se puede ejecutar (\`${m.error}\`) | - | - | - | - |`
      : `| ${nombre} | ${indice} | ${momento} | ${resumir(m.plan)} | ${m.devueltos} | ${m.docs} | ${m.claves} | ${m.ms} |`);
  }
});

print(`
## Cómo leer la tabla

- **COLLSCAN**: MongoDB revisa todos los documentos de la colección. **IXSCAN**: recorre el índice y solo abre los candidatos.
- \`docsExamined\` cerca de \`devueltos\` indica un índice selectivo. Con 5 a 300 documentos los milisegundos son casi 0; la diferencia que importa está en los documentos examinados y en la copia x100.
- En un 2dsphere las claves son celdas S2: \`keysExamined\` puede superar a \`docsExamined\`.
- \`$near\` y \`$geoNear\` **no se pueden ejecutar sin índice**, así que no tienen "antes" medible. La consulta comparable que sí corre sin índice es \`$geoWithin\` con \`$centerSphere\`.

## Para qué sirve cada índice

| Índice | Para qué |
|---|---|
| \`ovitrampas {ubicacion: "2dsphere"}\` | \`$near\` y \`$geoNear\` ordenan por distancia y **exigen** un índice geográfico: sin él la consulta falla. |
| \`viviendas {ubicacion: "2dsphere"}\` | Radio de intervención (\`$geoNear\` con \`maxDistance\`) y viviendas dentro de un barrio o círculo (\`$geoWithin\`), que sin índice obligan a recorrer todo. |
| \`barrios {geometria: "2dsphere"}\` | En qué barrio cae un punto (\`$geoIntersects\`). Con solo 5 polígonos la ganancia es mínima; además rechaza polígonos abiertos o que se cruzan. |
| \`focos {ubicacion: "2dsphere"}\` | Focos cerca de un punto. Los endpoints de esta fase buscan el foco por \`_id\`; el índice queda para las consultas por cercanía. |
| \`viviendas {barrio_id: 1}\` y \`focos {barrio_id: 1}\` | Buscar por barrio sin geometría: en el \`find\` por \`barrio_id\` se examinan solo las viviendas de ese barrio. |

**La densidad no mejora con \`{barrio_id: 1}\`**: el pipeline cuenta todos los focos y viviendas de todos los barrios, así que cada documento hay que leerlo de todos modos. Sin índice MongoDB resuelve el \`$lookup\` con un *hash join*; con índice usa *indexed loop join* y además lee claves. El índice se justifica por las consultas filtradas por barrio, no por este agregado.

\`barrio_id\` se guarda en cada punto al sembrar (calculado con \`$geoIntersects\`) porque \`$lookup\` no admite un operador geográfico con la geometría del documento de entrada. La siembra comprueba antes que los barrios no se toquen y que cada punto caiga en exactamente uno.

\`area_km2\` es una **aproximación**: fórmula del cordón sobre una proyección equirectangular local (longitud por el coseno de la latitud). Es válida para una zona pequeña cerca del ecuador como Machala, con error muy por debajo del 1 %; no es un cálculo geodésico.

## Resultados

5 ovitrampas más cercanas a \`[${punto}]\`:

| Ovitrampa | Barrio | Distancia (m) |
|---|---|---|`);
d.ovitrampas.aggregate([...cercanas("ovitrampas", punto), { $limit: 5 }])
  .forEach((o) => print(`| ${o._id} | ${o.barrio_id} | ${o.distancia_m.toFixed(1)} |`));

const enPunto = d.barrios.findOne({ geometria: { $geoIntersects: { $geometry: geo } } });
print(`
Barrio que contiene ese punto: **${enPunto.nombre}** (\`${enPunto._id}\`).

Radio de intervención de 200 m por foco:

| Foco | Fecha | Huevos | Viviendas a visitar |
|---|---|---|---|`);
const unicas = new Set();
d.focos.find().sort({ _id: 1 }).forEach((f) => {
  const ids = d.viviendas.aggregate(cercanas("viviendas", f.ubicacion.coordinates, { maxDistance: 200 }))
    .toArray().map((v) => v._id);
  ids.forEach((id) => unicas.add(id));
  print(`| ${f._id} | ${f.fecha.toISOString().slice(0, 10)} | ${f.huevos} | ${ids.length} |`);
});
print(`
Viviendas únicas a visitar entre todos los focos: **${unicas.size}**.

Densidad de focos por barrio:

| Barrio | Área (km2, aprox.) | Focos | Viviendas | Huevos | Focos por km2 |
|---|---|---|---|---|---|`);
d.barrios.aggregate(densidad).forEach((b) =>
  print(`| ${b.nombre} | ${b.area_km2.toFixed(3)} | ${b.focos} | ${b.viviendas} | ${b.huevos} | ${b.focos_por_km2} |`));

// Rechazos, con el validador y el indice reales sobre una coleccion temporal
const opciones = origen.getCollectionInfos({ name: "barrios" })[0].options;
d.createCollection("prueba_barrios", { validator: opciones.validator });
d.prueba_barrios.createIndex({ geometria: "2dsphere" });
const base = { nombre: "prueba", area_km2: 1, source: "SIMULADO" };
const poligono = (anillo) => ({ type: "Polygon", coordinates: [anillo] });
const invalidos = [
  ["Longitud fuera de rango", { ...base, geometria: poligono([[200, 0], [1, 0], [1, 1], [200, 0]]) }],
  ["source distinto de SIMULADO", { ...base, source: "REAL", geometria: poligono([[0, 0], [1, 0], [1, 1], [0, 0]]) }],
  ["Anillo sin cerrar", { ...base, geometria: poligono([[0, 0], [1, 0], [1, 1], [0, 1]]) }],
  ["Anillo que se cruza", { ...base, geometria: poligono([[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]]) }],
];
print(`
## Documentos rechazados

| Caso | Quién lo rechaza | Código |
|---|---|---|`);
// Control: el documento valido entra, asi que cada rechazo se debe a su defecto
d.prueba_barrios.insertOne({ _id: "control", ...base, geometria: poligono([[0, 0], [1, 0], [1, 1], [0, 0]]) });
for (const [caso, doc] of invalidos) {
  try {
    d.prueba_barrios.insertOne({ _id: caso, ...doc });
    print(`| ${caso} | NO SE RECHAZÓ | - |`);
  } catch (e) {
    const codigo = e.code || e.writeErrors?.[0]?.code;
    print(`| ${caso} | ${codigo === 121 ? "validador $jsonSchema" : "índice 2dsphere"} | ${codigo} |`);
  }
}

borrarTemporal(d);
