import { inicios } from './periodos';

describe('periodos de «Mis números» (hora de Ecuador, semana de lunes a domingo)', () => {
  const en = (instante: string) => {
    const { hoy, semana } = inicios(Date.parse(instante));
    return [hoy.toISOString(), semana.toISOString()];
  };

  it('el día empieza a medianoche de Ecuador y la semana el lunes', () => {
    // Viernes 18 de diciembre de 2026, 23:30 en Ecuador (ya es sábado en UTC)
    expect(en('2026-12-19T04:30:00Z')).toEqual(['2026-12-18T05:00:00.000Z', '2026-12-14T05:00:00.000Z']);
  });

  it('el domingo pertenece a la semana que empezó el lunes anterior', () => {
    expect(en('2026-12-20T15:00:00Z')).toEqual(['2026-12-20T05:00:00.000Z', '2026-12-14T05:00:00.000Z']);
    expect(en('2026-12-21T05:00:00Z')).toEqual(['2026-12-21T05:00:00.000Z', '2026-12-21T05:00:00.000Z']);
  });
});
