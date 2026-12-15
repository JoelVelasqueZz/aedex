import { DataSource, QueryRunner } from 'typeorm';

/** Filas devueltas por la consulta, también en UPDATE ... RETURNING. */
export async function filas<T = Record<string, any>>(
  q: QueryRunner,
  sql: string,
  parametros: unknown[] = [],
): Promise<T[]> {
  const r = await q.query(sql, parametros, true);
  return r.records as T[];
}

export function enTransaccion<T>(ds: DataSource, fn: (q: QueryRunner) => Promise<T>): Promise<T> {
  return ds.transaction((m) => fn(m.queryRunner!));
}

export const esDuplicado = (e: unknown): boolean =>
  (e as { code?: string; driverError?: { code?: string } })?.code === '23505' ||
  (e as { driverError?: { code?: string } })?.driverError?.code === '23505';
