// Evidencia de indices: explain("executionStats") antes y despues, y rechazo por $jsonSchema.
// Los datos son SIMULADOS y viven en la base aparte `evidencias_inspeccion`, que se borra al final.
// La salida es Markdown. Ver docs/evidencias/README.md.

const BASE = "evidencias_inspeccion";
const d = db.getSiblingDB(BASE);
d.dropDatabase();

// Generador determinista: la misma corrida produce los mismos datos
let semilla = 42;
const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;

const INICIO = new Date("2026-06-01T00:00:00Z").getTime();
const zonas = ["z-centro", "z-norte", "z-sur", "z-puerto", "z-este"];
const trampas = Array.from({ length: 500 }, (_, i) => ({
  _id: `trampa-simulada-${i}`,
  zona_id: zonas[i % zonas.length],
  ubicacion: { type: "Point", coordinates: [-79.97 + azar() * 0.03, -3.27 + azar() * 0.03] },
}));
d.trampas.insertMany(trampas);

const TOTAL = 20000;
for (let base = 0; base < TOTAL; base += 5000) {
  d.inspecciones.insertMany(Array.from({ length: 5000 }, (_, i) => {
    const t = trampas[Math.floor(azar() * trampas.length)];
    return {
      _id: `inspeccion-simulada-${base + i}`,
      objeto_id: t._id,
      zona_id: t.zona_id,
      timestamp: new Date(INICIO + Math.floor(azar() * 180 * 86400000)),
      gps: t.ubicacion,
      formulario: { estado: azar() < 0.4 ? "CON_AGUA" : "SECA", huevos: Math.floor(azar() * 60) },
      sincronizado: azar() > 0.005,
      simulado: true,
    };
  }));
}

const punto = trampas[7].ubicacion.coordinates;
const cerca = { $geoWithin: { $centerSphere: [punto, 30 / 6378100] } };
const consultas = [
  ["Historial de una trampa", "{ objeto_id: 1, timestamp: -1 }",
    () => d.inspecciones.find({ objeto_id: trampas[7]._id }).sort({ timestamp: -1 })],
  ["Inspecciones de una zona en una semana", "{ zona_id: 1, timestamp: -1 }",
    () => d.inspecciones.find({ zona_id: "z-centro",
      timestamp: { $gte: new Date("2026-09-07T00:00:00Z"), $lt: new Date("2026-09-14T00:00:00Z") } })
      .sort({ timestamp: -1 })],
  ["Pendientes de publicar", "parcial { timestamp: -1 } sobre sincronizado:false",
    () => d.inspecciones.find({ sincronizado: false }).sort({ timestamp: -1 })],
  ["Inspecciones a 30 m de un punto", "{ gps: '2dsphere' }",
    () => d.inspecciones.find({ gps: cerca })],
  ["Trampas a 30 m del tecnico (geocerca)", "{ ubicacion: '2dsphere' }",
    () => d.trampas.find({ ubicacion: cerca })],
];

function etapas(plan) {
  if (!plan) return [];
  if (plan.queryPlan) return etapas(plan.queryPlan);
  return [plan.stage, ...etapas(plan.inputStage), ...(plan.inputStages || []).flatMap(etapas)];
}
function medir(consulta) {
  const e = consulta().explain("executionStats");
  const s = e.executionStats;
  return {
    plan: etapas(e.queryPlanner.winningPlan).join(" < "),
    devueltos: s.nReturned,
    docs: s.totalDocsExamined,
    claves: s.totalKeysExamined,
    ms: s.executionTimeMillis,
  };
}

const antes = consultas.map(([, , q]) => medir(q));

// Los mismos indices que crea inspection-service (src/mongo/esquema.ts)
d.inspecciones.createIndex({ gps: "2dsphere" });
d.inspecciones.createIndex({ objeto_id: 1, timestamp: -1 });
d.inspecciones.createIndex({ zona_id: 1, timestamp: -1 });
d.inspecciones.createIndex({ timestamp: -1 }, { partialFilterExpression: { sincronizado: false } });
d.trampas.createIndex({ ubicacion: "2dsphere" });

const despues = consultas.map(([, , q]) => medir(q));

print("# Indices: explain() antes y despues");
print("");
print(`Datos **simulados**: ${TOTAL} inspecciones y ${trampas.length} trampas en la base \`${BASE}\`.`);
print(`Ejecutado el ${new Date().toISOString().slice(0, 10)} con MongoDB ${db.version()}. Los tiempos dependen del equipo.`);
print("");
print("| Consulta | Indice | | Plan | Devueltos | Docs examinados | Claves examinadas | ms |");
print("|---|---|---|---|---|---|---|---|");
consultas.forEach(([nombre, indice], i) => {
  for (const [momento, m] of [["antes", antes[i]], ["despues", despues[i]]]) {
    print(`| ${nombre} | \`${indice}\` | ${momento} | ${m.plan} | ${m.devueltos} | ${m.docs} | ${m.claves} | ${m.ms} |`);
  }
});
print("");
d.dropDatabase();

// Validacion de esquema, sobre la coleccion real que crea el servicio
const real = db.getSiblingDB("inspection_db");
print("## Validacion de esquema ($jsonSchema)");
print("");
print("Insercion invalida en `inspection_db.inspecciones` (huevos negativos y faltan campos obligatorios):");
print("");
print("```");
try {
  real.inspecciones.insertOne({ _id: "evidencia-invalida", formulario: { estado: "MOJADA", huevos: -5 } });
  real.inspecciones.deleteOne({ _id: "evidencia-invalida" });
  print("ERROR: el documento NO fue rechazado. Arrancar inspection-service para crear el validador.");
} catch (e) {
  print(`Rechazado, codigo ${e.code || e.writeErrors?.[0]?.code}: ${e.message}`);
}
print("```");
