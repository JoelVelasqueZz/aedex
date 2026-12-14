import { TAMANOS, severidad, simbolo } from './simbologia';

const U = { media: 20, alta: 50 };

describe('simbología', () => {
  it('usa los cortes de las alertas', () => {
    expect([1, 19, 20, 49, 50].map((h) => severidad(h, U))).toEqual(['BAJA', 'BAJA', 'MEDIA', 'MEDIA', 'ALTA']);
    expect(severidad(80, { media: 100, alta: 200 })).toBe('BAJA');
  });

  it('sin huevos o sin umbrales no hay severidad', () => {
    expect(severidad(0, U)).toBeNull();
    expect(severidad(80, null)).toBeNull();
  });

  it('el tamaño de un foco crece con la severidad y el texto la dice', () => {
    const tamanos = [5, 30, 90].map((h) => simbolo('focos', h, U).tamano);
    expect(tamanos).toEqual([...tamanos].sort((a, b) => a - b));
    expect(new Set(tamanos).size).toBe(3);
    expect(simbolo('focos', 90, U).clase).toContain('sev-alta');
    expect(simbolo('focos', 90, U).titulo).toBe('90 huevos, severidad alta');
  });

  it('los símbolos son pequeños para dejar ver los barrios', () => {
    expect(TAMANOS).toEqual({ BAJA: 10, MEDIA: 13, ALTA: 17 });
    expect(simbolo('ovitrampas', 0, U).tamano).toBe(9);
    expect(simbolo('ovitrampas', 90, U).tamano).toBeLessThanOrEqual(22);
  });

  it('una ovitrampa con focos es más grande que su foco, para que se vea debajo', () => {
    for (const h of [5, 30, 90]) {
      expect(simbolo('ovitrampas', h, U).tamano).toBeGreaterThan(simbolo('focos', h, U).tamano);
    }
    expect(simbolo('ovitrampas', 0, U)).toMatchObject({ clase: 'punto punto-ovitrampas vacia', titulo: 'sin focos' });
  });
});
