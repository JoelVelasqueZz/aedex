import { HttpErrorResponse } from '@angular/common/http';
import { codigoError, mensajeError, motivoError } from './mensajes';

/** El navegador no entrega un Error: es un objeto con `code` y `message`. */
const errorGps = (code: number) => ({ code, message: 'User denied Geolocation' });

describe('mensajeError', () => {
  it('explica que el permiso de ubicación está denegado', () => {
    expect(mensajeError(errorGps(1))).toBe('el permiso está denegado; revísalo en Más, Avanzado, Permisos');
  });

  it('explica que no hay señal de ubicación', () => {
    expect(mensajeError(errorGps(2))).toBe('el GPS no está disponible');
  });

  it('explica que la ubicación tardó demasiado', () => {
    expect(mensajeError(errorGps(3))).toBe('tardó demasiado; prueba de nuevo a cielo abierto');
  });

  it('usa el mensaje de un objeto que no es Error', () => {
    expect(mensajeError({ message: 'algo falló' })).toBe('algo falló');
  });
});

describe('mensajeError con la cámara', () => {
  const fallo = (nombre: string) => mensajeError(new DOMException('Permission denied', nombre));

  it.each([
    ['NotAllowedError', 'La cámara está bloqueada. Permítela en los ajustes del navegador o del teléfono y vuelve a intentar.'],
    ['NotFoundError', 'No se encontró ninguna cámara en este equipo.'],
    ['NotReadableError', 'Otra aplicación está usando la cámara. Ciérrala y vuelve a intentar.'],
  ])('explica %s en español y qué hacer', (nombre, texto) => expect(fallo(nombre)).toBe(texto));
});

describe('mensajeError con el servidor', () => {
  const http = (status: number, error: unknown = null) => mensajeError(new HttpErrorResponse({ status, error }));

  it('sin conexión, un fallo del servidor o su propio mensaje', () => {
    expect(http(0)).toBe('No hay conexión con el servidor. Revisa tu internet y vuelve a intentar.');
    expect(http(503)).toBe('El servidor tuvo un problema. Vuelve a intentar en un momento.');
    expect(http(409, { message: 'La trampa está en estado INACTIVO' })).toBe('La ovitrampa está en estado INACTIVO');
  });
});

describe('codigoError', () => {
  it('da un código corto que se puede decir por teléfono', () => {
    expect(codigoError(new HttpErrorResponse({ status: 0 }))).toBe('E-RED');
    expect(codigoError(new HttpErrorResponse({ status: 503 }))).toBe('E-503');
    expect(codigoError(new Error('x'))).toBe('E-APP');
  });
});

describe('lo guardado y lo que se lee', () => {
  it('en la cola queda lo que dijo el servidor; la persona lee «ovitrampa» y no «geocerca»', () => {
    const e = new HttpErrorResponse({ status: 422, error: { message: 'Fuera de la geocerca: a 56 m de la trampa (máximo 30 m)' } });
    expect(motivoError(e)).toBe('Fuera de la geocerca: a 56 m de la trampa (máximo 30 m)');
    expect(mensajeError(e)).toBe('Se tomó muy lejos: a 56 m de la ovitrampa (máximo 30 m)');
  });
});
