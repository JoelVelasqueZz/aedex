import { distanciaMetros } from '../core/geo';
import { Borrador, validarBorrador } from './formulario';

const bueno: Borrador = { estado: 'CON_AGUA', huevos: 3, observaciones: '', gps: { lat: -3.2581, lng: -79.9554, precision: 5 } };

describe('validarBorrador', () => {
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
