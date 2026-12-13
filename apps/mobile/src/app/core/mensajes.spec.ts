import { mensajeError } from './mensajes';

/** El navegador no entrega un Error: es un objeto con `code` y `message`. */
const errorGps = (code: number) => ({ code, message: 'User denied Geolocation' });

describe('mensajeError', () => {
  it('explica que el permiso de ubicación está denegado', () => {
    expect(mensajeError(errorGps(1))).toBe('el permiso está denegado. Actívelo en los ajustes del navegador o del teléfono');
  });

  it('explica que no hay señal de ubicación', () => {
    expect(mensajeError(errorGps(2))).toBe('el GPS no está disponible');
  });

  it('explica que la ubicación tardó demasiado', () => {
    expect(mensajeError(errorGps(3))).toBe('se agotó el tiempo de espera; pruebe de nuevo a cielo abierto');
  });

  it('usa el mensaje de un objeto que no es Error', () => {
    expect(mensajeError({ message: 'algo falló' })).toBe('algo falló');
  });
});
