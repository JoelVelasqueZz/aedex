import { MigrationInterface, QueryRunner } from 'typeorm';

/** PostGIS ya existe: lo instala infra/postgres/init-dbs.sh como superusuario. */
export class Inicial1765600000000 implements MigrationInterface {
  name = 'Inicial1765600000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE zona (
        id             VARCHAR(64)  PRIMARY KEY CHECK (id ~ '^[a-z0-9-]+$'),
        nombre         VARCHAR(120) NOT NULL,
        parroquia      VARCHAR(120) NOT NULL,
        geom           geometry(Polygon, 4326) NOT NULL CHECK (ST_IsValid(geom)),
        creado_en      TIMESTAMPTZ  NOT NULL DEFAULT now(),
        actualizado_en TIMESTAMPTZ  NOT NULL DEFAULT now()
      );
      CREATE INDEX zona_geom_idx ON zona USING GIST (geom);

      CREATE TABLE objeto_campo (
        id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        tipo           VARCHAR(20)  NOT NULL CHECK (tipo IN ('OVITRAMPA', 'PUNTO_CRITICO', 'VIVIENDA')),
        nombre         VARCHAR(120) NOT NULL,
        zona_id        VARCHAR(64)  NOT NULL REFERENCES zona (id),
        ubicacion      geometry(Point, 4326) NOT NULL,
        estado         VARCHAR(10)  NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'INACTIVO', 'RETIRADO')),
        creado_en      TIMESTAMPTZ  NOT NULL DEFAULT now(),
        actualizado_en TIMESTAMPTZ  NOT NULL DEFAULT now()
      );
      CREATE INDEX objeto_campo_ubicacion_idx ON objeto_campo USING GIST (ubicacion);
      CREATE INDEX objeto_campo_zona_idx ON objeto_campo (zona_id);

      CREATE TABLE etiqueta (
        id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        objeto_id  UUID        NOT NULL REFERENCES objeto_campo (id),
        canal      VARCHAR(3)  NOT NULL CHECK (canal IN ('NFC', 'QR')),
        uid_fisico VARCHAR(64),
        firma      VARCHAR(64) NOT NULL,
        bloqueada  BOOLEAN     NOT NULL DEFAULT false,
        activa     BOOLEAN     NOT NULL DEFAULT true,
        creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      -- Una sola etiqueta activa por objeto y canal
      CREATE UNIQUE INDEX etiqueta_activa_idx ON etiqueta (objeto_id, canal) WHERE activa;
      CREATE UNIQUE INDEX etiqueta_uid_idx ON etiqueta (uid_fisico) WHERE uid_fisico IS NOT NULL;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE etiqueta; DROP TABLE objeto_campo; DROP TABLE zona;');
  }
}
