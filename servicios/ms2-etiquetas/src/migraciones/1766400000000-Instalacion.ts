import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Activación por primer escaneo: una ovitrampa puede existir sin ubicación hasta que el
 * técnico la instala. No toca ninguna fila: las que había siguen ACTIVO con su ubicación.
 */
export class Instalacion1766400000000 implements MigrationInterface {
  name = 'Instalacion1766400000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      -- Tanda de etiquetas QR impresas. No es la columna lote, que marca los datos de demostración.
      CREATE TABLE lote_qr (
        id         UUID        PRIMARY KEY,
        cantidad   INTEGER     NOT NULL CHECK (cantidad BETWEEN 1 AND 100),
        nota       VARCHAR(120),
        creado_por BIGINT      NOT NULL,
        creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE SEQUENCE ovitrampa_codigo_seq;

      ALTER TABLE objeto_campo
        ALTER COLUMN estado TYPE VARCHAR(12),
        ALTER COLUMN zona_id DROP NOT NULL,
        ALTER COLUMN ubicacion DROP NOT NULL,
        ADD COLUMN instalado_en TIMESTAMPTZ,
        ADD COLUMN lote_qr_id UUID REFERENCES lote_qr (id),
        DROP CONSTRAINT objeto_campo_estado_check,
        ADD CONSTRAINT objeto_campo_estado_check
          CHECK (estado IN ('SIN_INSTALAR', 'ACTIVO', 'INACTIVO', 'RETIRADO')),
        ADD CONSTRAINT objeto_campo_ubicacion_check CHECK (
          CASE estado
            WHEN 'SIN_INSTALAR' THEN tipo = 'OVITRAMPA' AND ubicacion IS NULL AND zona_id IS NULL
            WHEN 'RETIRADO'     THEN (ubicacion IS NULL) = (zona_id IS NULL)
            ELSE ubicacion IS NOT NULL AND zona_id IS NOT NULL
          END
        );
      CREATE INDEX objeto_campo_lote_qr_idx ON objeto_campo (lote_qr_id) WHERE lote_qr_id IS NOT NULL;

      -- Las zonas van como texto, sin clave foránea: el historial no debe impedir borrar una zona.
      CREATE TABLE movimiento_objeto (
        id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        objeto_id          UUID         NOT NULL REFERENCES objeto_campo (id) ON DELETE CASCADE,
        tipo               VARCHAR(12)  NOT NULL CHECK (tipo IN ('INSTALACION', 'REUBICACION', 'RETIRO')),
        ubicacion_anterior geometry(Point, 4326),
        zona_anterior      VARCHAR(64),
        ubicacion          geometry(Point, 4326),
        zona_id            VARCHAR(64),
        precision_m        DOUBLE PRECISION CHECK (precision_m > 0),
        usuario_id         BIGINT       NOT NULL,
        capturado_en       TIMESTAMPTZ  NOT NULL,
        registrado_en      TIMESTAMPTZ  NOT NULL DEFAULT now(),
        capturado_offline  BOOLEAN      NOT NULL DEFAULT false,
        CHECK (CASE tipo
          WHEN 'RETIRO' THEN ubicacion IS NULL AND zona_id IS NULL
          ELSE ubicacion IS NOT NULL AND zona_id IS NOT NULL AND precision_m IS NOT NULL
        END)
      );
      CREATE INDEX movimiento_objeto_idx ON movimiento_objeto (objeto_id, registrado_en DESC);
    `);
  }

  /** Pierde el historial y los lotes; por eso no sigue si hay trampas que el esquema anterior no admite. */
  async down(q: QueryRunner): Promise<void> {
    const [{ n }] = await q.query('SELECT count(*)::int AS n FROM objeto_campo WHERE ubicacion IS NULL');
    if (n > 0) throw new Error(`Hay ${n} ovitrampas sin ubicación: el esquema anterior no las admite`);
    await q.query(`
      DROP TABLE movimiento_objeto;
      ALTER TABLE objeto_campo
        DROP CONSTRAINT objeto_campo_ubicacion_check,
        DROP CONSTRAINT objeto_campo_estado_check,
        DROP COLUMN lote_qr_id,
        DROP COLUMN instalado_en,
        ALTER COLUMN ubicacion SET NOT NULL,
        ALTER COLUMN zona_id SET NOT NULL,
        ALTER COLUMN estado TYPE VARCHAR(10),
        ADD CONSTRAINT objeto_campo_estado_check CHECK (estado IN ('ACTIVO', 'INACTIVO', 'RETIRADO'));
      DROP SEQUENCE ovitrampa_codigo_seq;
      DROP TABLE lote_qr;
    `);
  }
}
