import { distanciaMetros } from '../core/geo';
import { reducir } from './dispositivo';
import { Borrador, ajustarHuevos, chipUbicacion, validarBorrador } from './formulario';

const bueno: Borrador = { estado: 'CON_AGUA', huevos: 3, observaciones: '', gps: { lat: -3.2581, lng: -79.9554, precision: 5 } };

describe('validarBorrador', () => {
  it('dice qué hacer, en frases completas', () => {
    expect(validarBorrador({ ...bueno, estado: undefined })).toEqual(['Indica si la ovitrampa tiene agua o está seca.']);
    expect(validarBorrador({ ...bueno, huevos: null })).toEqual(['Escribe cuántos huevos contaste, aunque sean 0.']);
    for (const m of validarBorrador({ estado: undefined, huevos: -1, observaciones: 'x'.repeat(1001) })) {
      expect(m).toMatch(/^[A-ZÁÉÍÓÚ].*\.$/);
    }
  });

  it('acepta un formulario completo, también sin huevos', () => {
    expect(validarBorrador(bueno)).toEqual([]);
    expect(validarBorrador({ ...bueno, estado: 'SECA', huevos: 0 })).toEqual([]);
  });

  it.each([
    ['sin estado', { estado: undefined }],
    ['sin conteo', { huevos: null }],
    ['con huevos negativos', { huevos: -1 }],
    ['con decimales', { huevos: 1.5 }],
    ['con demasiados huevos', { huevos: 100_001 }],
    ['sin ubicación', { gps: undefined }],
    ['con observaciones enormes', { observaciones: 'x'.repeat(1001) }],
  ])('rechaza uno %s', (_n, cambio) => expect(validarBorrador({ ...bueno, ...cambio } as Borrador)).toHaveLength(1));
});

it('distanciaMetros mide como la geocerca (unos 55 m por 0,0005° de latitud)', () => {
  const d = distanciaMetros({ lat: -3.2581, lng: -79.9554 }, { lat: -3.2586, lng: -79.9554 });
  expect(d).toBeGreaterThan(54);
  expect(d).toBeLessThan(57);
});

describe('ajustarHuevos', () => {
  it.each([
    [null, 1, 1],
    ['', 1, 1],
    [null, -1, 0],
    [0, -1, 0],
    [7, 1, 8],
    ['12', -1, 11],
    [100_000, 1, 100_000],
    [2.7, 1, 3],
    ['abc', 1, 1],
  ])('de %s con %i queda en %i', (valor, paso, esperado) => expect(ajustarHuevos(valor, paso)).toBe(esperado));
});

describe('reducir', () => {
  it('encoge el lado mayor hasta el máximo y no agranda las pequeñas', () => {
    expect(reducir(4000, 3000, 1280)).toEqual({ ancho: 1280, alto: 960 });
    expect(reducir(600, 800, 1280)).toEqual({ ancho: 600, alto: 800 });
  });
});

describe('chipUbicacion', () => {
  const gps = { lat: 0, lng: 0, precision: 5 };

  it('mientras busca no dice ni bien ni mal', () => {
    expect(chipUbicacion(true, undefined, null)).toMatchObject({ clase: '', texto: 'Buscando ubicación' });
  });

  it('sin ubicación avisa en ámbar', () => {
    expect(chipUbicacion(false, undefined, null)).toMatchObject({ clase: 'vt-chip--medio', texto: 'Sin ubicación' });
  });

  it('dentro de la geocerca va en verde con la distancia', () => {
    expect(chipUbicacion(false, gps, 30)).toMatchObject({ clase: 'vt-chip--bajo', texto: 'A 30 m de la ovitrampa (±5 m)' });
  });

  it('fuera de la geocerca lo dice con palabras, no solo con color', () => {
    expect(chipUbicacion(false, gps, 31)).toMatchObject({ clase: 'vt-chip--critico', texto: 'A 31 m: fuera del rango (±5 m)' });
  });

  it('un margen mayor que la geocerca se avisa con forma y texto', () => {
    expect(chipUbicacion(false, { ...gps, precision: 45 }, 3)).toMatchObject({
      clase: 'vt-chip--medio', icono: 'warning-outline', texto: 'GPS poco preciso (±45 m)',
    });
  });

  it('sin coordenadas de la trampa solo confirma que hay ubicación', () => {
    expect(chipUbicacion(false, gps, null)).toMatchObject({ clase: 'vt-chip--bajo', texto: 'Ubicación lista (±5 m)' });
  });
});
