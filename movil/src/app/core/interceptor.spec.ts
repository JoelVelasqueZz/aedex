import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { tokenDePrueba } from '../testing/testing';
import { sesionInterceptor } from './interceptor';
import { Sesion } from './sesion';

describe('sesionInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let sesion: Sesion;
  const token = tokenDePrueba();

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([sesionInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(Sesion);
    sesion.usar(token);
  });

  it('añade el token a las APIs propias, no al login ni a otros sitios', () => {
    http.get('/api/trampas').subscribe();
    http.post('/api/auth/login', {}).subscribe();
    http.get('https://ejemplo.org/x').subscribe();
    expect(backend.expectOne('/api/trampas').request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(backend.expectOne('/api/auth/login').request.headers.has('Authorization')).toBe(false);
    expect(backend.expectOne('https://ejemplo.org/x').request.headers.has('Authorization')).toBe(false);
  });

  it('ante un 401 cierra la sesión y va al login', async () => {
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const error = vi.fn();
    http.get('/api/trampas').subscribe({ error });
    backend.expectOne('/api/trampas').flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(error).toHaveBeenCalled();
    expect(sesion.usuario()).toBeNull();
    expect(navegar).toHaveBeenCalledWith('/login');
  });
});

describe('sesionInterceptor: sesión que termina sola', () => {
  it('un 401 deja la marca de sesión expirada y no toca la cola de inspecciones', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([sesionInterceptor])), provideHttpClientTesting()],
    });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const sesion = TestBed.inject(Sesion);
    sesion.usar(tokenDePrueba());
    expect(sesion.expirada()).toBe(false);
    TestBed.inject(HttpClient).get('/api/trampas').subscribe({ error: () => undefined });
    TestBed.inject(HttpTestingController).expectOne('/api/trampas').flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(sesion.expirada()).toBe(true);
    expect(sesion.usuario()).toBeNull();
  });
});
