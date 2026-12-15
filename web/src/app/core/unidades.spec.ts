import { area, distancia } from './unidades';

describe('unidades', () => {
  it('distancias en metros o en kilómetros', () => {
    expect(distancia(87.4, 'm')).toBe('87 m');
    expect(distancia(87.4, 'km')).toBe('0,09 km');
    expect(distancia(1500, 'km')).toBe('1,5 km');
  });

  it('áreas en km² o en hectáreas', () => {
    expect(area(2.01, 'km2')).toBe('2,01 km²');
    expect(area(2.01, 'ha')).toBe('201 ha');
  });
});
