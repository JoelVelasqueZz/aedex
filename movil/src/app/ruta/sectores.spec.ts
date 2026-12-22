import { DIAS_SIN_LECTURA, UltimaLectura, diasDesde, sinLectura, textoHace, textoUltima } from '../core/lecturas';
import { sectoresDe } from './sectores';

const item = (zona: string, estado: 'PENDIENTE' | 'VISITADA' | 'RECHAZADA') => ({ trampa: { zona_id: zona }, estado });
const nombre = (z: string) => ({ a: 'Centro', b: 'Barrio Sur', c: 'Puerto' })[z as 'a'] ?? z;

describe('ruta por sector', () => {
  it('agrupa por zona y pone primero donde más falta', () => {
    const s = sectoresDe([item('a', 'VISITADA'), item('a', 'PENDIENTE'), item('b', 'PENDIENTE'), item('b', 'RECHAZADA'), item('b', 'VISITADA'), item('c', 'VISITADA')], nombre);
    expect(s).toEqual([
      { id: 'b', nombre: 'Barrio Sur', total: 3, porLeer: 2 },
      { id: 'a', nombre: 'Centro', total: 2, porLeer: 1 },
      { id: 'c', nombre: 'Puerto', total: 1, porLeer: 0 },
    ]);
  });

  it('a igual falta, por nombre; una rechazada cuenta como por leer', () => {
    const s = sectoresDe([item('c', 'RECHAZADA'), item('a', 'PENDIENTE')], nombre);
    expect(s.map((x) => x.nombre)).toEqual(['Centro', 'Puerto']);
    expect(sectoresDe([], nombre)).toEqual([]);
  });
});

describe('ovitrampas sin lectura', () => {
  const ahora = new Date('2026-12-20T12:00:00Z');
  const l = (id: string, ultima: string | null): UltimaLectura => ({ objeto_id: id, nombre: id.toUpperCase(), zona_id: 'a', ultima_lectura: ultima });

  it('cuenta días enteros y una fecha futura cuenta como hoy', () => {
    expect(diasDesde('2026-12-20T08:00:00Z', ahora)).toBe(0);
    expect(diasDesde('2026-12-19T11:00:00Z', ahora)).toBe(1);
    expect(diasDesde('2026-12-01T12:00:00Z', ahora)).toBe(19);
    expect(diasDesde('2027-01-01T00:00:00Z', ahora)).toBe(0);
    expect(diasDesde(null, ahora)).toBeNull();
    expect(diasDesde('no es fecha', ahora)).toBeNull();
  });

  it('lista las que pasan del límite: primero las nunca leídas y luego las más antiguas', () => {
    const lista = [l('b', '2026-12-10T10:00:00Z'), l('a', '2026-12-18T10:00:00Z'), l('c', null), l('d', '2026-11-01T10:00:00Z'), l('e', '2026-12-13T10:00:00Z')];
    const r = sinLectura(lista, DIAS_SIN_LECTURA, ahora);
    expect(r.map((x) => x.objeto_id)).toEqual(['c', 'd', 'b']);
    expect(r.map((x) => x.dias)).toEqual([null, 49, 10]);
    // Justo en el límite todavía no cuenta
    expect(sinLectura([l('x', '2026-12-13T12:00:00Z')], 7, ahora)).toEqual([]);
  });

  it('las frases', () => {
    expect([null, 0, 1, 9].map(textoHace)).toEqual(['Nunca leída', 'Leída hoy', 'Hace 1 día', 'Hace 9 días']);
    expect([null, 0, 1, 9].map(textoUltima)).toEqual(['nunca', 'hoy', 'hace 1 día', 'hace 9 días']);
  });
});
