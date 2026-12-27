/**
 * Asignación inicial: las parroquias que cada técnico ya visita en los datos de demostración.
 * Solo lee visitas y trampas, y solo escribe en `asignaciones`.
 */
import { Db } from 'mongodb';
import { Asignacion } from '../dominio';
import { LOTE } from '../demo/lote';
import { ASIGNACIONES } from './asignaciones.service';

export interface Propuesta {
  tecnico_id: number;
  parroquias: string[];
}

/** La parroquia oficial; si varios técnicos la comparten, las urbanas que visita cada uno. */
export async function proponer(db: Db): Promise<Propuesta[]> {
  const lugares = await db
    .collection('inspecciones')
    .aggregate<{ parroquia: string; tecnicos: number[]; visitas: { tecnico: number; urbana?: string }[] }>([
      { $match: { lote: LOTE } },
      { $group: { _id: { tecnico: '$tecnico_id', trampa: '$objeto_id' } } },
      { $lookup: { from: 'trampas', localField: '_id.trampa', foreignField: '_id', as: 'trampa' } },
      { $set: { trampa: { $first: '$trampa' } } },
      { $match: { 'trampa.parroquia_id': { $exists: true } } },
      {
        $group: {
          _id: '$trampa.parroquia_id',
          tecnicos: { $addToSet: '$_id.tecnico' },
          visitas: { $addToSet: { tecnico: '$_id.tecnico', urbana: '$trampa.urbana_id' } },
        },
      },
      { $project: { _id: 0, parroquia: '$_id', tecnicos: 1, visitas: 1 } },
    ])
    .toArray();

  const porTecnico = new Map<number, Set<string>>();
  for (const { parroquia, tecnicos, visitas } of lugares) {
    for (const { tecnico, urbana } of visitas) {
      const codigo = tecnicos.length > 1 && urbana ? urbana : parroquia;
      porTecnico.set(tecnico, (porTecnico.get(tecnico) ?? new Set()).add(codigo));
    }
  }
  return [...porTecnico]
    .map(([tecnico_id, codigos]) => ({ tecnico_id, parroquias: [...codigos].sort() }))
    .sort((a, b) => a.tecnico_id - b.tecnico_id);
}

/** Devuelve a quiénes se les guardó. Quien ya tenía asignación, aunque vacía, se queda como está. */
export async function aplicar(db: Db, propuesta: Propuesta[]): Promise<number[]> {
  const guardados: number[] = [];
  for (const { tecnico_id, parroquias } of propuesta) {
    const { upsertedCount } = await db.collection<Asignacion>(ASIGNACIONES).updateOne(
      { _id: tecnico_id },
      { $setOnInsert: { parroquias, asignado_por: null, actualizado_en: new Date() } },
      { upsert: true },
    );
    if (upsertedCount) guardados.push(tecnico_id);
  }
  return guardados;
}
