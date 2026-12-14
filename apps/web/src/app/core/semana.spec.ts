import { semanaEpi } from './semana';

describe('Semana epidemiológica (domingo a sábado)', () => {
  it.each([
    ['2026-01-04T12:00:00Z', 2026, 1],
    ['2026-01-03T12:00:00Z', 2025, 53],
    ['2026-12-12T12:00:00Z', 2026, 49],
    ['2026-12-13T12:00:00Z', 2026, 50],
    // La semana con al menos cuatro días de enero es la 1, aunque empiece en diciembre
    ['2025-01-01T12:00:00Z', 2025, 1],
    ['2024-12-29T12:00:00Z', 2025, 1],
  ])('%s es la semana %i-%i', (fecha, anio, semana) => {
    expect(semanaEpi(new Date(fecha))).toMatchObject({ anio, semana });
  });

  it('usa la hora de Ecuador y entrega los límites', () => {
    // Domingo 13 a las 02:00 UTC todavía es sábado 12 en Ecuador
    const s = semanaEpi(new Date('2026-12-13T02:00:00Z'));
    expect(s.semana).toBe(49);
    expect(s.inicio.toISOString()).toBe('2026-12-06T05:00:00.000Z');
    expect(s.fin.toISOString()).toBe('2026-12-13T05:00:00.000Z');
  });
});
