import { CANTONES } from '../core/canton';
import { CENTROS_CANTON, hace, textoUbicacion } from './ubicacion-aproximada';

describe('ubicación aproximada', () => {
  it('hay un centro para cada uno de los 14 cantones, dentro de El Oro', () => {
    expect(Object.keys(CENTROS_CANTON).sort()).toEqual([...CANTONES].sort());
    for (const { lat, lng } of Object.values(CENTROS_CANTON)) {
      expect(lat).toBeGreaterThan(-4.1);
      expect(lat).toBeLessThan(-3.0);
      expect(lng).toBeGreaterThan(-80.4);
      expect(lng).toBeLessThan(-79.4);
    }
  });

  it('dice qué tan vieja es la ubicación guardada', () => {
    const ahora = 10_000_000_000;
    expect(hace(ahora - 20_000, ahora)).toBe('hace un momento');
    expect(hace(ahora - 5 * 60_000, ahora)).toBe('hace 5 min');
    expect(hace(ahora - 3 * 3_600_000, ahora)).toBe('hace 3 horas');
    expect(hace(ahora - 24 * 3_600_000, ahora)).toBe('hace 1 día');
  });

  it('la revisión nombra la ubicación aproximada y solo el GPS cuenta como zona medida', () => {
    expect(textoUbicacion('GPS', null)).toBe('Zona de unos 100 m');
    expect(textoUbicacion('ULTIMA', null)).toMatch(/Aproximada/);
    expect(textoUbicacion('CANTON', 'Machala')).toBe('Aproximada: centro de Machala');
  });
});
