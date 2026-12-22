import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { sesionInterceptor } from './interceptor';
import { token } from '../testing/pruebas';
import { Sesion } from './sesion';

describe('sesionInterceptor', () => {
  let http: HttpClient;
  let api: HttpTestingController;
  let sesion: Sesion;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([sesionInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    api = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(Sesion);
    sesion.usar(token());
  });

  const pedir = (url: string) => {
    http.get(url).subscribe({ error: () => undefined });
    return api.expectOne(url);
  };

  it('añade el token solo a la API propia', () => {
    expect(pedir('http://127.0.0.1:8080/api/zonas').request.headers.get('Authorization')).toBe(`Bearer ${sesion.token}`);
    expect(pedir('https://tile.openstreetmap.org/1/1/1.png').request.headers.has('Authorization')).toBe(false);
    expect(pedir('http://malo.example/api/zonas').request.headers.has('Authorization')).toBe(false);
    expect(pedir('http://127.0.0.1:8080/api/auth/login').request.headers.has('Authorization')).toBe(false);
  });

  it('con un 401 cierra la sesión y va al login', () => {
    const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    pedir('http://127.0.0.1:8080/api/zonas').flush({}, { status: 401, statusText: 'x' });
    expect(sesion.usuario()).toBeNull();
    expect(ir).toHaveBeenCalledWith(['/login'], expect.anything());
  });

  it('si la cuenta cambió, lo deja dicho para el login', () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    pedir('http://127.0.0.1:8080/api/zonas').flush({ codigo: 'CUENTA_CAMBIADA' }, { status: 401, statusText: 'x' });
    expect(sesion.motivo()).toContain('Tu cuenta cambió');
  });

  it('un 401 normal no dice que la cuenta cambió', () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    pedir('http://127.0.0.1:8080/api/zonas').flush({}, { status: 401, statusText: 'x' });
    expect(sesion.motivo()).toBe('');
  });

  it('otra petición que sale ya sin token no borra el motivo ni vuelve a navegar', () => {
    const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    pedir('http://127.0.0.1:8080/api/zonas').flush({ codigo: 'CUENTA_CAMBIADA' }, { status: 401, statusText: 'x' });
    pedir('http://127.0.0.1:8080/api/trampas').flush({}, { status: 401, statusText: 'x' });
    expect(sesion.motivo()).toContain('Tu cuenta cambió');
    expect(ir).toHaveBeenCalledTimes(1);
  });

  it('un 401 tardío del token anterior no cierra la sesión nueva', () => {
    const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const tardia = pedir('http://127.0.0.1:8080/api/zonas');
    sesion.usar(token({ rol: 'SUPERVISOR' }));
    tardia.flush({ codigo: 'CUENTA_CAMBIADA' }, { status: 401, statusText: 'x' });
    expect(sesion.usuario()?.rol).toBe('SUPERVISOR');
    expect(ir).not.toHaveBeenCalled();
  });

  it('un 403 no cierra la sesión', () => {
    pedir('http://127.0.0.1:8080/api/zonas').flush({}, { status: 403, statusText: 'x' });
    expect(sesion.usuario()).not.toBeNull();
  });
});
