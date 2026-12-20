import { leerSemana, restar, semanaDe } from './semana';

describe('semana epidemiológica en hora de Ecuador', () => {
  const de = (instante: string) => semanaDe(new Date(instante)).id;

  it('va de domingo a sábado y la 1 es la que contiene el 4 de enero', () => {
    expect(de('2026-01-03T12:00:00-05:00')).toBe('2025-53');
    expect(de('2026-01-04T12:00:00-05:00')).toBe('2026-01');
    expect(de('2026-12-19T12:00:00-05:00')).toBe('2026-50');
  });

  it('cambia a medianoche de Ecuador, no de UTC', () => {
    expect(de('2026-12-13T04:59:59Z')).toBe('2026-49');
    expect(de('2026-12-13T05:00:00Z')).toBe('2026-50');
    expect(semanaDe(new Date('2026-12-16T00:00:00Z'))).toEqual({
      id: '2026-50',
      desde: new Date('2026-12-13T05:00:00Z'),
      hasta: new Date('2026-12-20T05:00:00Z'),
    });
  });

  it('lee y resta semanas cruzando el año', () => {
    expect(restar(leerSemana('2026-01')!, 1).id).toBe('2025-53');
    expect(restar(leerSemana('2026-50')!, 4).id).toBe('2026-46');
    expect(leerSemana('2025-53')!.desde).toEqual(new Date('2025-12-28T05:00:00Z'));
    for (const mala of ['2026-00', '2026-53', '2026-1', 'hoy', '']) expect(leerSemana(mala)).toBeNull();
  });
});
