import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { CATALOGO, LOTE } from '../src/demo/catalogo';
import { idDeTrampa } from '../src/demo/siembra';
import { Inicial1765600000000 } from '../src/migraciones/1765600000000-Inicial';
import { Lote1765700000000 } from '../src/migraciones/1765700000000-Lote';
import { Instalacion1766400000000 } from '../src/migraciones/1766400000000-Instalacion';

jest.setTimeout(240_000);

const TOTAL = CATALOGO.reduce((n, z) => n + z.puntos.length, 0);
const HUELLA = `SELECT md5(string_agg(t::text, '|' ORDER BY id)) AS h FROM
  (SELECT id, tipo, nombre, zona_id, ST_AsText(ubicacion), estado, lote, creado_en, actualizado_en FROM objeto_campo) t`;

describe('migración de instalación sobre una base con datos', () => {
  let pg: StartedPostgreSqlContainer;
  let ds: DataSource;
  let antes: string;
  const huella = async () => (await ds.query(HUELLA))[0].h;
  const abrir = (migrations: Function[]) =>
    new DataSource({
      type: 'postgres', host: pg.getHost(), port: pg.getPort(), database: pg.getDatabase(),
      username: pg.getUsername(), password: pg.getPassword(), migrations: migrations as never[],
    }).initialize();
  const insertar = (campos: string, valores: string) =>
    ds.query(`INSERT INTO objeto_campo (tipo, nombre, ${campos}) VALUES ('OVITRAMPA', 'x', ${valores})`);

  beforeAll(async () => {
    pg = await new PostgreSqlContainer('postgis/postgis:16-3.4').start();
    ds = await abrir([Inicial1765600000000, Lote1765700000000]);
    await ds.runMigrations();
    for (const z of CATALOGO) {
      await ds.query(
        `INSERT INTO zona (id, nombre, parroquia, geom, lote) VALUES ($1, $2, $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), $5)`,
        [z.id, z.nombre, z.canton, JSON.stringify({ type: 'Polygon', coordinates: [z.anillo] }), LOTE],
      );
      for (const p of z.puntos) {
        await ds.query(
          `INSERT INTO objeto_campo (id, tipo, nombre, zona_id, ubicacion, lote)
           VALUES ($1, 'OVITRAMPA', $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326), $6)`,
          [idDeTrampa(z.id, p.osm), p.osm.slice(0, 100), z.id, ...p.coordenadas, LOTE],
        );
      }
    }
    antes = await huella();
    await ds.destroy();
    ds = await abrir([Inicial1765600000000, Lote1765700000000, Instalacion1766400000000]);
    await ds.runMigrations();
  });

  afterAll(async () => {
    await ds?.destroy();
    await pg?.stop();
  });

  it('las trampas simuladas quedan idénticas, activas y sin fecha de instalación', async () => {
    expect(await huella()).toBe(antes);
    const [r] = await ds.query(
      `SELECT count(*)::int AS n FROM objeto_campo WHERE estado = 'ACTIVO' AND instalado_en IS NULL AND lote_qr_id IS NULL`,
    );
    expect(r.n).toBe(TOTAL);
  });

  const zona = `'${CATALOGO[0].id}'`;
  const punto = 'ST_SetSRID(ST_MakePoint(-79.9, -3.2), 4326)';
  it.each([
    ['ACTIVO sin ubicación', 'estado', `'ACTIVO'`],
    ['INACTIVO sin ubicación', 'estado', `'INACTIVO'`],
    ['SIN_INSTALAR con ubicación', 'estado, zona_id, ubicacion', `'SIN_INSTALAR', ${zona}, ${punto}`],
    ['RETIRADO con zona y sin ubicación', 'estado, zona_id', `'RETIRADO', ${zona}`],
    ['un estado desconocido', 'estado, zona_id, ubicacion', `'REUBICADA', ${zona}, ${punto}`],
  ])('la base rechaza %s', async (_, campos, valores) => {
    await expect(insertar(campos, valores)).rejects.toThrow(/check constraint/);
  });

  it('la base rechaza una vivienda SIN_INSTALAR', async () => {
    await expect(
      ds.query(`INSERT INTO objeto_campo (tipo, nombre, estado) VALUES ('VIVIENDA', 'x', 'SIN_INSTALAR')`),
    ).rejects.toThrow(/check constraint/);
  });

  it('se niega a deshacerse mientras haya trampas sin ubicación, y sin ellas vuelve al esquema anterior', async () => {
    await insertar('estado', `'SIN_INSTALAR'`);
    await expect(ds.undoLastMigration()).rejects.toThrow(/sin ubicación/);
    await ds.query(`DELETE FROM objeto_campo WHERE estado = 'SIN_INSTALAR'`);
    await ds.undoLastMigration();
    expect(await huella()).toBe(antes);
    await expect(insertar('estado', `'SIN_INSTALAR'`)).rejects.toThrow();
    await ds.runMigrations();
  });
});
