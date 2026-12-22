import { QueryRunner } from 'typeorm';
import { filas } from '../db';
import { PUNTO } from '../objetos/zona-de';

export interface Movimiento {
  /** Lo genera el teléfono; al retirar desde el panel lo pone la base. */
  id?: string;
  objeto_id: string;
  tipo: 'INSTALACION' | 'REUBICACION' | 'RETIRO';
  ubicacion_anterior: string | null;
  zona_anterior: string | null;
  ubicacion: string | null;
  zona_id: string | null;
  precision_m: number | null;
  usuario_id: string;
  capturado_en: string;
  capturado_offline: boolean;
}

/** Las ubicaciones van como GeoJSON en texto. */
export async function guardarMovimiento(q: QueryRunner, m: Movimiento): Promise<void> {
  await filas(
    q,
    `INSERT INTO movimiento_objeto (id, objeto_id, tipo, ubicacion_anterior, zona_anterior, ubicacion, zona_id,
                                    precision_m, usuario_id, capturado_en, capturado_offline)
     VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, ${PUNTO(4)}, $5, ${PUNTO(6)}, $7, $8, $9, $10, $11)`,
    [
      m.id ?? null, m.objeto_id, m.tipo, m.ubicacion_anterior, m.zona_anterior, m.ubicacion, m.zona_id,
      m.precision_m, m.usuario_id, m.capturado_en, m.capturado_offline,
    ],
  );
}
