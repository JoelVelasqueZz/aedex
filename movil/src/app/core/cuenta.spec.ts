import 'fake-indexeddb/auto';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones } from '../cola/cola';
import { tokenDePrueba } from '../testing/testing';
import { ApiCuenta, errorCuenta } from './cuenta';
import { CantonServicio } from './canton';
import { Sesion } from './sesion';

const ME = '/api/auth/me';
const REPORTES = '/api/inspecciones/reportes/mios';

function preparar() {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  TestBed.inject(Sesion).usar(tokenDePrueba('CIUDADANO', '9'));
  return TestBed.inject(HttpTestingController);
}

const esperar = async (http: HttpTestingController, url: string, metodo: string) => {
  let r!: ReturnType<HttpTestingController['expectOne']>;
  await vi.waitFor(() => void (r = http.expectOne((q) => q.url === url && q.method === metodo)));
  return r;
};

describe('cuenta propia', () => {
  it('los fallos se explican sin culpar a la sesión', () => {
    expect(errorCuenta(new HttpErrorResponse({ status: 403 }))).toBe('La contraseña no es correcta.');
    expect(errorCuenta(new HttpErrorResponse({ status: 429 }))).toContain('Demasiados intentos');
    expect(errorCuenta(new HttpErrorResponse({ status: 400 }))).toContain('al menos 8 caracteres');
  });

  it('cambiar el nombre y la contraseña manda lo que dice el servidor y nada más', async () => {
    const http = preparar();
    const api = TestBed.inject(ApiCuenta);
    const a = api.renombrar('Ana');
    const r1 = await esperar(http, ME, 'PUT');
    expect(r1.request.body).toEqual({ nombre: 'Ana' });
    r1.flush({});
    await a;
    const b = api.cambiarPassword('Actual123', 'Nueva12345');
    const r2 = await esperar(http, `${ME}/password`, 'PUT');
    expect(r2.request.body).toEqual({ passwordActual: 'Actual123', passwordNueva: 'Nueva12345' });
    r2.flush(null, { status: 204, statusText: 'No Content' });
    await b;
  });

  it('el nombre se lee una vez, se actualiza al cambiarlo y no pasa a la siguiente persona', async () => {
    const http = preparar();
    const api = TestBed.inject(ApiCuenta);
    const a = api.cargarNombre();
    (await esperar(http, ME, 'GET')).flush({ id: 9, nombre: 'Ana Ruiz', email: 'x', rol: 'CIUDADANO' });
    await a;
    expect(api.nombre()).toBe('Ana Ruiz');
    await api.cargarNombre();
    http.expectNone(ME);
    const b = api.renombrar('Ana María');
    (await esperar(http, ME, 'PUT')).flush({});
    await b;
    expect(api.nombre()).toBe('Ana María');
    TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '10'));
    expect(api.nombre()).toBe('');
  });

  it('sin señal el nombre queda vacío, no molesta y se vuelve a intentar', async () => {
    const http = preparar();
    const api = TestBed.inject(ApiCuenta);
    const a = api.cargarNombre();
    (await esperar(http, ME, 'GET')).error(new ProgressEvent('error'));
    await a;
    expect(api.nombre()).toBe('');
    const b = api.cargarNombre();
    (await esperar(http, ME, 'GET')).flush({ nombre: 'Ana' });
    await b;
    expect(api.nombre()).toBe('Ana');
  });

  it('borrar: comprueba la contraseña, luego los reportes, luego la cuenta, y limpia el teléfono', async () => {
    const http = preparar();
    const cola = TestBed.inject(ColaInspecciones);
    await cola.guardarBorrador({ usuario: '9', objetoId: 'REPORTE', nombre: 'x', actualizado: 1, canal: 'MANUAL' } as never);
    await cola.guardarBorrador({ usuario: '10', objetoId: 'REPORTE', nombre: 'otra persona', actualizado: 1, canal: 'MANUAL' } as never);
    await TestBed.inject(CantonServicio).elegir('Machala');

    const hecho = TestBed.inject(ApiCuenta).eliminarTodo('Mi-clave-123');
    const v = await esperar(http, `${ME}/verificar`, 'POST');
    expect(v.request.body).toEqual({ password: 'Mi-clave-123' });
    v.flush(null, { status: 204, statusText: 'No Content' });
    (await esperar(http, REPORTES, 'DELETE')).flush(null, { status: 204, statusText: 'No Content' });
    const c = await esperar(http, ME, 'DELETE');
    expect(c.request.body).toEqual({ password: 'Mi-clave-123' });
    c.flush(null, { status: 204, statusText: 'No Content' });
    await hecho;

    expect(TestBed.inject(Sesion).usuario()).toBeNull();
    expect(await cola.borradores('9')).toHaveLength(0);
    expect(await cola.borradores('10')).toHaveLength(1);
    expect(TestBed.inject(CantonServicio).elegido()).toBeNull();
    http.verify();
  });

  it('con la contraseña incorrecta no se borra nada', async () => {
    const http = preparar();
    const hecho = TestBed.inject(ApiCuenta).eliminarTodo('mala');
    (await esperar(http, `${ME}/verificar`, 'POST')).flush({}, { status: 403, statusText: 'Forbidden' });
    await expect(hecho).rejects.toBeInstanceOf(HttpErrorResponse);
    http.expectNone(REPORTES);
    expect(TestBed.inject(Sesion).usuario()).not.toBeNull();
  });

  it('si falla a medias se puede repetir: sigue en pie la sesión y el segundo intento termina', async () => {
    const http = preparar();
    const api = TestBed.inject(ApiCuenta);
    const ok = { status: 204, statusText: 'No Content' };

    const primero = api.eliminarTodo('Mi-clave-123');
    (await esperar(http, `${ME}/verificar`, 'POST')).flush(null, ok);
    (await esperar(http, REPORTES, 'DELETE')).flush(null, ok);
    (await esperar(http, ME, 'DELETE')).flush({}, { status: 503, statusText: 'Unavailable' });
    await expect(primero).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(TestBed.inject(Sesion).usuario()).not.toBeNull();

    const segundo = api.eliminarTodo('Mi-clave-123');
    (await esperar(http, `${ME}/verificar`, 'POST')).flush(null, ok);
    (await esperar(http, REPORTES, 'DELETE')).flush(null, ok); // ya no hay reportes: no es un error
    (await esperar(http, ME, 'DELETE')).flush(null, ok);
    await segundo;
    expect(TestBed.inject(Sesion).usuario()).toBeNull();
  });
});
