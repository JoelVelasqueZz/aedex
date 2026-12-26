import { randomUUID } from 'node:crypto';
import { bearer, crearEntorno, Entorno, eventualmente } from './entorno';

jest.setTimeout(180_000);

const STREAM = 'eventos:inspecciones';
const LOTE = 'datos-demo';

describe('datos de demostración (e2e)', () => {
  let entorno: Entorno;
  let url: string;

  beforeAll(async () => {
    entorno = await crearEntorno();
    ({ url } = await entorno.iniciar());
  });
  afterAll(async () => {
    await entorno?.cerrar();
  });

  const publicar = (campos: Record<string, string>) => entorno.redis.xadd(STREAM, '*', ...Object.entries(campos).flat());
  const inspeccion = (zona_id: string, extra: Record<string, string> = {}) =>
    publicar({
      evento: 'inspection.created',
      inspeccion_id: randomUUID(),
      objeto_id: randomUUID(),
      zona_id,
      tipo: 'OVITRAMPA',
      huevos: '25',
      timestamp: new Date(Date.now() - 3_600_000).toISOString(),
      ...extra,
    });
  const col = (nombre: string) => entorno.db.collection(nombre);
  const lista = async (consulta: string): Promise<any> =>
    (await fetch(`${url}/api/notificaciones${consulta}`, { headers: { authorization: bearer('SUPERVISOR') } })).json();

  it('marca con el lote lo que nace de datos sembrados, sin mostrarlo en la API', async () => {
    for (let i = 0; i < 3; i++) await inspeccion('sim-a', { lote: LOTE });
    await inspeccion('z-real');

    await eventualmente(async () => {
      expect(await col('alertas').countDocuments()).toBe(5); // 4 de ovitrampa y la reincidencia de sim-a
    });
    expect(await col('alertas').countDocuments({ zona_id: 'sim-a', lote: LOTE })).toBe(4);
    expect(await col('positivas').countDocuments({ lote: LOTE })).toBe(3);
    expect(await col('alertas').countDocuments({ zona_id: 'z-real', lote: { $exists: true } })).toBe(0);
    const { items } = await lista('?zona_id=sim-a');
    expect(items).toHaveLength(4);
    expect(items.every((a: object) => !('lote' in a))).toBe(true);
  });

  it('lo sembrado se avisa minutos después de su visita, aunque sea de hace meses; lo real, al llegar', async () => {
    const visita = new Date(Date.now() - 90 * 86_400_000);
    const inicio = Date.now();
    await inspeccion('sim-vieja', { lote: LOTE, timestamp: visita.toISOString() });
    await inspeccion('z-vieja', { timestamp: visita.toISOString() });
    await eventualmente(async () => expect(await col('alertas').countDocuments({ zona_id: { $in: ['sim-vieja', 'z-vieja'] } })).toBe(2));
    const [sembrada, real] = await Promise.all(['sim-vieja', 'z-vieja'].map((zona_id) => col('alertas').findOne({ zona_id })));
    const minutos = (sembrada!.creada_en.getTime() - visita.getTime()) / 60_000;
    expect(minutos).toBeGreaterThanOrEqual(1);
    expect(minutos).toBeLessThan(5);
    expect(real!.creada_en.getTime()).toBeGreaterThanOrEqual(inicio - 1000);
    await col('alertas').deleteMany({ zona_id: { $in: ['sim-vieja', 'z-vieja'] } });
    await col('positivas').deleteMany({ zona_id: { $in: ['sim-vieja', 'z-vieja'] } });
  });

  it('filtra por varias zonas separadas por comas', async () => {
    expect((await lista('?zona_id=sim-a')).total).toBe(4);
    expect((await lista('?zona_id=sim-a,z-real')).total).toBe(5);
    expect((await lista(`?zona_id=${Array.from({ length: 20 }, (_, i) => `sim-zona-larga-${i}`).join(',')},z-real`)).total).toBe(1);
  });

  it('demo.borrado quita solo el lote y deja volver a sembrar las mismas inspecciones', async () => {
    const repetida = { inspeccion_id: randomUUID(), lote: LOTE };
    await inspeccion('sim-b', repetida);
    await publicar({ evento: 'demo.borrado' }); // sin lote: no borra nada
    await publicar({ evento: 'demo.borrado', lote: LOTE, timestamp: new Date().toISOString() });
    await inspeccion('sim-b', repetida);

    await eventualmente(async () => {
      expect(await col('alertas').countDocuments({ lote: LOTE })).toBe(1);
      expect(await col('positivas').countDocuments({ lote: LOTE })).toBe(1);
      expect(await col('alertas').countDocuments({ zona_id: 'sim-a' })).toBe(0);
    });
    expect(await col('alertas').countDocuments({ zona_id: 'z-real' })).toBe(1);
    expect(await col('positivas').countDocuments({ zona_id: 'z-real' })).toBe(1);
  });
});
