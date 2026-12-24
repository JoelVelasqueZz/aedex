import { desdeDia, hace, hastaDia } from './fechas';

describe('Fechas de filtro (hora de Ecuador)', () => {
  it('«desde» es la medianoche de ese día y «hasta» la del día siguiente', () => {
    expect(desdeDia('2026-12-13')).toBe('2026-12-13T05:00:00.000Z');
    expect(hastaDia('2026-12-31')).toBe('2027-01-01T05:00:00.000Z');
  });

  it('«hace N días» cuenta días de calendario de Ecuador, no horas redondeadas', () => {
    const noche = Date.parse('2026-12-23T21:48:00-05:00');
    expect(hace('2026-12-16T08:20:00-05:00', noche)).toBe('hace 7 días');
    expect(hace('2026-12-16T23:50:00-05:00', Date.parse('2026-12-23T23:55:00-05:00'))).toBe('hace 7 días');
    expect(hace('2026-12-21T23:00:00-05:00', Date.parse('2026-12-23T05:00:00-05:00'))).toBe('anteayer');
    expect(hace('2026-12-22T20:00:00-05:00', noche)).toBe('ayer');
    expect(hace('2026-12-23T19:58:00-05:00', noche)).toBe('hace 1 hora');
    expect(hace('2026-12-23T21:47:30-05:00', noche)).toBe('ahora');
  });

  it('sin fecha, sin filtro', () => {
    expect(desdeDia('')).toBeUndefined();
    expect(hastaDia('')).toBeUndefined();
  });
});
