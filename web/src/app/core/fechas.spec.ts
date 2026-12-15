import { desdeDia, hastaDia } from './fechas';

describe('Fechas de filtro (hora de Ecuador)', () => {
  it('«desde» es la medianoche de ese día y «hasta» la del día siguiente', () => {
    expect(desdeDia('2026-12-13')).toBe('2026-12-13T05:00:00.000Z');
    expect(hastaDia('2026-12-31')).toBe('2027-01-01T05:00:00.000Z');
  });

  it('sin fecha, sin filtro', () => {
    expect(desdeDia('')).toBeUndefined();
    expect(hastaDia('')).toBeUndefined();
  });
});
