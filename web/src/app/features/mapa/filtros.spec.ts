import { SIN_FILTROS, etiquetas, parametros, validar } from './filtros';

describe('filtros del mapa', () => {
  const llenos = { barrio: 'barrio-01', huevosMin: 10, huevosMax: 60, desde: '2026-11-01', hasta: '2026-12-01' };

  it('sin filtros no manda parámetros', () => {
    expect(parametros(SIN_FILTROS)).toEqual({});
  });

  it('los días son de hora de Ecuador y completos', () => {
    expect(parametros(llenos)).toEqual({
      barrio: 'barrio-01',
      huevos_min: '10',
      huevos_max: '60',
      desde: '2026-11-01T00:00:00-05:00',
      hasta: '2026-12-01T23:59:59.999-05:00',
    });
  });

  it('cero huevos es un filtro, no un campo vacío', () => {
    expect(parametros({ ...SIN_FILTROS, huevosMax: 0 })).toEqual({ huevos_max: '0' });
  });

  it.each([
    [{ desde: '2026-12-02', hasta: '2026-12-01' }, 'fecha'],
    [{ huevosMin: 60, huevosMax: 10 }, 'mínimo'],
    [{ huevosMin: -1 }, 'entero'],
    [{ huevosMax: 1.5 }, 'entero'],
  ])('rechaza %o', (cambio, palabra) => {
    expect(validar({ ...SIN_FILTROS, ...cambio })).toContain(palabra);
  });

  it('acepta filtros correctos', () => {
    expect(validar(llenos)).toBeNull();
  });

  it('cada filtro activo tiene su etiqueta en palabras', () => {
    expect(etiquetas(llenos, new Map([['barrio-01', 'Centro']])).map((e) => e.texto)).toEqual([
      'Barrio: Centro',
      'Huevos: 10 a 60',
      'Desde 01/11/2026',
      'Hasta 01/12/2026',
    ]);
    expect(etiquetas({ ...SIN_FILTROS, huevosMin: 5 }, new Map()).map((e) => e.texto)).toEqual(['Huevos: 5 o más']);
    expect(etiquetas(SIN_FILTROS, new Map())).toEqual([]);
  });
});
