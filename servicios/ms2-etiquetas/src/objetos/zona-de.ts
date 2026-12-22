import { QueryRunner } from 'typeorm';
import { filas } from '../db';

export const PUNTO = (n: number) => `ST_SetSRID(ST_GeomFromGeoJSON($${n}), 4326)`;

/** Zona que contiene el punto (GeoJSON en texto). Si hay varias, la más pequeña. */
export async function zonaDe(q: QueryRunner, punto: string): Promise<string | undefined> {
  const [r] = await filas<{ id: string }>(
    q,
    `SELECT id FROM zona WHERE ST_Covers(geom, ${PUNTO(1)}) ORDER BY ST_Area(geom) LIMIT 1`,
    [punto],
  );
  return r?.id;
}
