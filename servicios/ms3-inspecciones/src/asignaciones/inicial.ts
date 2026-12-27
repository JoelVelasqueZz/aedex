/**
 * Asignación inicial de parroquias, a partir de las visitas de demostración:
 *   node dist/asignaciones/inicial.js            muestra la propuesta, sin escribir
 *   node dist/asignaciones/inicial.js --aplicar  la guarda; quien ya tiene asignación se queda como está
 */
import { cargarConfig } from '../config';
import { Asignacion } from '../dominio';
import { BaseDatos } from '../mongo/base-datos';
import { ASIGNACIONES } from './asignaciones.service';
import { aplicar, proponer } from './propuesta';

async function main(opciones: string[]): Promise<void> {
  if (opciones.some((o) => o !== '--aplicar')) throw new Error('La única opción es --aplicar');
  const bd = await BaseDatos.conectar(cargarConfig());
  try {
    const propuesta = await proponer(bd.db);
    const nombres = new Map<string, string>();
    for (const capa of ['parroquias', 'parroquias_urbanas']) {
      const lista = bd.db.collection<{ _id: string; nombre: string }>(capa).find({}, { projection: { nombre: 1 } });
      for await (const p of lista) nombres.set(p._id, capa === 'parroquias' ? p.nombre : `${p.nombre} (urbana)`);
    }
    const guardados = opciones.length ? await aplicar(bd.db, propuesta) : [];
    const yaTenian = new Set((await bd.db.collection<Asignacion>(ASIGNACIONES).find().toArray()).map((a) => a._id));
    for (const { tecnico_id, parroquias } of propuesta) {
      const estado = guardados.includes(tecnico_id) ? 'guardada' : yaTenian.has(tecnico_id) ? 'ya tenía, sin cambios' : 'propuesta';
      console.log(`Técnico ${tecnico_id} [${estado}]: ${parroquias.map((c) => nombres.get(c) ?? c).join(', ')}`);
    }
    if (!propuesta.length) console.log('No hay visitas de demostración: nada que asignar.');
    else if (!opciones.length) console.log('Nada se ha guardado. Para guardarla: --aplicar');
  } finally {
    await bd.onApplicationShutdown();
  }
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
