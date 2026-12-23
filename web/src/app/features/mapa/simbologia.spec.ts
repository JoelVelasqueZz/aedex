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

  it('el marcador deja sitio a la cifra y la ovitrampa queda debajo, más pequeña', () => {
    expect(TAMANOS).toEqual({ BAJA: 28, MEDIA: 32, ALTA: 38 });
    for (const h of [0, 5, 30, 90]) {
      expect(simbolo('ovitrampas', h, U).tamano).toBe(14);
      expect(simbolo('ovitrampas', h, U).tamano).toBeLessThan(simbolo('focos', h, U).tamano);
    }
  });

  it('no leída, leída sin huevos y desconocida no se confunden', () => {
    const vistas = (['sin-huevos', 'sin-lectura', 'desconocida'] as const).map((l) => simbolo('ovitrampas', 0, U, l));
    expect(vistas.map((v) => v.titulo)).toEqual(['leída sin huevos', 'sin lectura', 'sin lectura conocida']);
    expect(new Set(vistas.map((v) => v.clase)).size).toBe(3);
    for (const v of vistas) expect(v.clase).toContain('punto punto-ovitrampas vacia');
  });

  it('sin saber nada, lo dice: nunca «sin huevos» por defecto', () => {
    expect(simbolo('ovitrampas', 0, U).titulo).toBe('sin lectura conocida');
  });
});
