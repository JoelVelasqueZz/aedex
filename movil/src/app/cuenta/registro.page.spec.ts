import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { RegistroPage } from './registro.page';

describe('crear cuenta', () => {
  let pagina: RegistroPage;
  let http: HttpTestingController;
  const navegar = vi.fn(async () => true);
  const espera = () => new Promise((r) => setTimeout(r));

  beforeEach(() => {
    localStorage.clear();
    navegar.mockClear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: Router, useValue: { navigateByUrl: navegar } }],
    });
    http = TestBed.inject(HttpTestingController);
    pagina = TestBed.runInInjectionContext(() => new RegistroPage());
    pagina.nombre = '  Persona de Prueba ';
    pagina.email = ' persona@test.ec ';
    pagina.password = 'clave-de-prueba';
  });
  afterEach(() => http.verify());

  it.each([
    ['nombre', ' ', 'Escribe tu nombre.'],
    ['email', 'sin-arroba', 'Escribe un correo válido.'],
    ['password', '1234567', 'La contraseña debe tener entre 8 y 72 caracteres.'],
    ['password', 'ñ'.repeat(37), 'La contraseña debe tener entre 8 y 72 caracteres.'],
  ] as const)('no envía nada si %s no sirve (%s)', async (campo, valor, mensaje) => {
    pagina[campo] = valor;
    await pagina.crear();
    expect(pagina.error()).toBe(mensaje);
  });

  it('con todo vacío marca los tres campos a la vez y no envía nada', async () => {
    pagina.nombre = pagina.email = pagina.password = '';
    await pagina.crear();
    expect(pagina.errores()).toEqual({
      nombre: 'Escribe tu nombre.',
      email: 'Escribe un correo válido.',
      password: 'La contraseña debe tener entre 8 y 72 caracteres.',
    });
  });

  it('registra sin elegir rol, entra y va a la app del ciudadano', async () => {
    const hecho = pagina.crear();
    const alta = http.expectOne('/api/auth/register');
    expect(alta.request.body).toEqual({ nombre: 'Persona de Prueba', email: 'persona@test.ec', password: 'clave-de-prueba' });
    alta.flush({}, { status: 201, statusText: 'Created' });
    await espera();
    http.expectOne('/api/auth/login').flush({ accessToken: tokenDePrueba('CIUDADANO', '9') });
    await hecho;
    expect(TestBed.inject(Sesion).usuario()?.rol).toBe('CIUDADANO');
    expect(navegar).toHaveBeenCalledWith('/ciudadano', { replaceUrl: true });
    expect(pagina.password).toBe('');
  });

  it.each([
    [409, 'Ese correo ya tiene una cuenta. Entra con él o usa otro.'],
    [429, 'Demasiados intentos. Espera un minuto y vuelve a probar.'],
    [400, 'Revisa el nombre, el correo y la contraseña.'],
    [500, 'El servidor tuvo un problema. Vuelve a intentar en un momento.'],
  ])('con un %i lo explica en español', async (status, mensaje) => {
    const hecho = pagina.crear();
    http.expectOne('/api/auth/register').flush({}, { status, statusText: 'error' });
    await hecho;
    expect(pagina.error()).toBe(mensaje);
    expect(navegar).not.toHaveBeenCalled();
  });

  it('si la cuenta se crea pero no se puede entrar, manda a la entrada', async () => {
    const hecho = pagina.crear();
    http.expectOne('/api/auth/register').flush({}, { status: 201, statusText: 'Created' });
    await espera();
    http.expectOne('/api/auth/login').error(new ProgressEvent('error'));
    await hecho;
    expect(navegar).toHaveBeenCalledWith('/login', { replaceUrl: true });
  });
});
