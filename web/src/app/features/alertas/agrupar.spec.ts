import { Alerta } from '../../core/alertas-api';
import { deLaSemana, porSeveridad, porZona, titular } from './agrupar';

const alerta = (id: string, cambio: Partial<Alerta> = {}): Alerta => ({
  id, regla: 'OVITRAMPA_POSITIVA', severidad: 'BAJA', zona_id: 'z1', inspeccion_id: 'i', huevos: 3,
  mensaje: id, ocurrida_en: '2026-12-10T15:00:00Z', creada_en: '2026-12-10T15:00:01Z', ...cambio,
});
const AHORA = Date.parse('2026-12-12T00:00:00Z');

describe('Alertas por importancia', () => {
  it('separa por gravedad, con la más reciente primero', () => {
    const g = porSeveridad([alerta('a'), alerta('b', { ocurrida_en: '2026-12-11T00:00:00Z' }), alerta('c', { severidad: 'CRITICA' })]);
    expect(g.BAJA.map((a) => a.id)).toEqual(['b', 'a']);
    expect([g.CRITICA.length, g.ALTA.length, g.MEDIA.length]).toEqual([1, 0, 0]);
  });

  it('agrupa por zona sin perder ninguna y resume los huevos', () => {
    const z = porZona([alerta('a'), alerta('b', { huevos: 18 }), alerta('c', { zona_id: 'z2', huevos: 1 }), alerta('d', { zona_id: 'z3', huevos: undefined })]);
    expect(z.map((x) => [x.zona, x.items.length, x.huevos])).toEqual([['z1', 2, '3 a 18 huevos'], ['z3', 1, ''], ['z2', 1, '1 huevo']]);
  });

  it('las de la semana van primero, por huevos, y las anteriores por fecha', () => {
    const vieja = (id: string) => alerta(id, { ocurrida_en: '2026-11-01T00:00:00Z' });
    const r = deLaSemana([alerta('a', { huevos: 57 }), alerta('b', { huevos: 89 }), { ...vieja('c'), huevos: 200 }], AHORA);
    expect([r.orden.map((a) => a.id), r.semana]).toEqual([['b', 'a', 'c'], 2]);
    expect(deLaSemana([], AHORA)).toEqual({ orden: [], semana: 0 });
  });

  it('el título cuenta solo las graves de los últimos 7 días', () => {
    const t = (...l: Alerta[]) => titular(porSeveridad(l), AHORA);
    const [critica, alta] = [alerta('c', { severidad: 'CRITICA' }), alerta('d', { severidad: 'ALTA' })];
    expect(t(critica, alta, { ...alta, id: 'e' })).toBe('1 alerta crítica y 2 altas en los últimos 7 días');
    expect(t(alta)).toBe('1 alerta alta en los últimos 7 días');
    expect(t(alerta('b'), { ...critica, ocurrida_en: '2026-11-01T00:00:00Z' })).toBe('Sin alertas graves en los últimos 7 días');
  });
});
