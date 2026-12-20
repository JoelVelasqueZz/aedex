import { MigrationInterface, QueryRunner } from 'typeorm';

/** Marca las filas sembradas por un lote de demostración. Nula en todo lo demás. */
export class Lote1765700000000 implements MigrationInterface {
  name = 'Lote1765700000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE zona ADD COLUMN lote VARCHAR(32)');
    await q.query('ALTER TABLE objeto_campo ADD COLUMN lote VARCHAR(32)');
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE objeto_campo DROP COLUMN lote');
    await q.query('ALTER TABLE zona DROP COLUMN lote');
  }
}
