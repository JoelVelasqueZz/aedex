import { randomUUID } from 'node:crypto';
import { cargarCantones } from '../src/cantones/carga';
import { CANTONES } from '../src/cantones/limites';
import { CATALOGO } from '../src/demo/catalogo';
import { borrarDemo, sembrarDemo } from '../src/demo/siembra';
import { EventosService } from '../src/eventos/eventos.service';
import { arrancar, Entorno, token } from './apoyo';

jest.setTimeout(240_000);

const LOS_14 = [
  'Arenillas', 'Atahualpa', 'Balsas', 'Chilla', 'El Guabo', 'Huaquillas', 'Las Lajas',
  'Machala', 'Marcabelí', 'Pasaje', 'Piñas', 'Portovelo', 'Santa Rosa', 'Zaruma',
];

describe('zonas cantonales de respaldo (e2e)', () => {
  let e: Entorno;
  let eventos: EventosService;
  const cargar = () => cargarCantones(e.ds, eventos);
  const zonas = () => e.ds.query(`SELECT id, nombre, parroquia, lote, actualizado_en FROM zona WHERE id LIKE 'canton-%' ORDER BY id`);
  const publicadas = async () => (await e.redis.xrange('eventos:zonas', '-', '+')).filter(([, c]) => c.some((v) => v.startsWith('canton-')));
  const instalar = async (lng: number, lat: number) => {
    const lote = await e.http().post('/api/objetos/lotes').set('Authorization', token('ADMIN')).send({ id: randomUUID(), cantidad: 1 }).expect(201);
    const id = lote.body.trampas[0].id;
    return e.http().post(`/api/objetos/${id}/instalacion`).set('Authorization', token('TECNICO')).send({
      id: randomUUID(), firma: e.firma.firmar(id), gps: { lat, lng, precision: 5 },
      capturado_en: new Date().toISOString(), capturado_offline: false,
    });
  };

  beforeAll(async () => {
    e = await arrancar();
    eventos = e.app.get(EventosService);
  });
  afterAll(() => e?.cerrar());

  it('están los 14 cantones, una vez cada uno', () => {
    expect(CANTONES.map((c) => c.canton).sort()).toEqual([...LOS_14].sort());
    expect(new Set(CANTONES.map((c) => c.id)).size).toBe(14);
  });

  it('carga las 14 zonas con el cantón como parroquia, sin marca de demostración, y publica cada una', async () => {
    expect(await cargar()).toEqual({ creadas: 14, actualizadas: 0, sin_cambios: 0 });
    const lista = await zonas();
    expect(lista).toHaveLength(14);
    expect(lista.find((z: any) => z.id === 'canton-pinas')).toMatchObject({ nombre: 'Cantón Piñas', parroquia: 'Piñas', lote: null });
    expect(await publicadas()).toHaveLength(14);
  });

  it('repetir no duplica ni cambia nada, pero vuelve a publicar por si se perdió algún evento', async () => {
    const antes = await zonas();
    expect(await cargar()).toEqual({ creadas: 0, actualizadas: 0, sin_cambios: 14 });
    expect(await zonas()).toEqual(antes);
    expect(await publicadas()).toHaveLength(28);
  });

  it('devuelve a su sitio una que se haya cambiado', async () => {
    await e.http().patch('/api/zonas/canton-balsas').set('Authorization', token('ADMIN')).send({ nombre: 'Otra' }).expect(200);
    expect(await cargar()).toEqual({ creadas: 0, actualizadas: 1, sin_cambios: 13 });
    expect((await zonas()).find((z: any) => z.id === 'canton-balsas').nombre).toBe('Cantón Balsas');
  });

  it('son válidas, no se solapan y no dejan huecos entre ellas', async () => {
    const [r] = await e.ds.query(`
      SELECT bool_and(ST_IsValid(geom)) AS validas, ST_GeometryType(ST_Union(geom)) AS tipo, ST_NRings(ST_Union(geom)) AS anillos,
             (SELECT count(*)::int FROM zona a JOIN zona b ON a.id < b.id AND ST_Relate(a.geom, b.geom, '2********')) AS solapes
        FROM zona WHERE id LIKE 'canton-%'`);
    expect(r).toEqual({ validas: true, tipo: 'ST_Polygon', anillos: 1, solapes: 0 });
  });

  it('un punto fuera de las simuladas cae en su cantón', async () => {
    for (const [lng, lat, zona] of [
      [-79.995, -3.265, 'canton-machala'],
      [-80.035, -3.258, 'canton-santa-rosa'], // isla Jambelí
      [-79.8, -3.7, 'canton-pinas'],
    ] as const) {
      expect((await instalar(lng, lat)).body).toMatchObject({ estado: 'ACTIVO', zona_id: zona });
    }
  });

  it('fuera de la provincia sigue sin zona', async () => {
    expect((await instalar(-79.9, -2.19)).status).toBe(422);
  });

  it('donde hay zona simulada gana la simulada, y cada una está en el cantón que declara', async () => {
    await sembrarDemo(e.ds, e.firma, eventos);
    const [lng, lat] = CATALOGO[0].puntos[0].coordenadas;
    expect((await instalar(lng, lat)).body.zona_id).toBe(CATALOGO[0].id);
    const mal = await e.ds.query(`
      SELECT o.nombre FROM objeto_campo o JOIN zona s ON s.id = o.zona_id
       WHERE o.lote IS NOT NULL AND NOT EXISTS
         (SELECT 1 FROM zona c WHERE c.id LIKE 'canton-%' AND c.parroquia = s.parroquia AND ST_Covers(c.geom, o.ubicacion))`);
    expect(mal).toEqual([]);
  });

  it('borrar los datos de demostración no toca las cantonales', async () => {
    const antes = await zonas();
    await borrarDemo(e.ds, eventos);
    expect(await zonas()).toEqual(antes);
  });
});
