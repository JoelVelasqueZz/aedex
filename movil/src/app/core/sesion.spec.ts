import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { tokenDePrueba } from '../testing/testing';
import { Sesion, decodificarToken } from './sesion';

describe('decodificarToken', () => {
  it('extrae id, correo, rol y vencimiento', () => {
    expect(decodificarToken(tokenDePrueba('SUPERVISOR', '3'))).toMatchObject({ id: '3', rol: 'SUPERVISOR', email: 'tecnico@test.ec' });
  });

  it('devuelve null si no es un JWT', () => {
    expect(decodificarToken('basura')).toBeNull();
    expect(decodificarToken('a.b.c')).toBeNull();
    expect(decodificarToken('')).toBeNull();
  });
});

describe('Sesion', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  it('entra contra auth-service, recuerda la sesión y la cierra', async () => {
    const sesion = TestBed.inject(Sesion);
    const entrada = sesion.entrar('tecnico@test.ec', 'clave-de-prueba');
    const peticion = TestBed.inject(HttpTestingController).expectOne('/api/auth/login');
    expect(peticion.request.body).toEqual({ email: 'tecnico@test.ec', password: 'clave-de-prueba' });
    const token = tokenDePrueba();
    peticion.flush({ accessToken: token, tokenType: 'Bearer', expiresIn: 3600 });
    await entrada;
    expect(sesion.usuario()?.rol).toBe('TECNICO');
    expect(sesion.token).toBe(token);

    // Tras recargar la app la sesión sigue
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const otra = TestBed.inject(Sesion);
    await otra.cargar();
    expect(otra.usuario()?.id).toBe('7');
    expect(otra.vencida()).toBe(false);

    await otra.salir();
    expect(otra.usuario()).toBeNull();
    await otra.cargar();
    expect(otra.usuario()).toBeNull();
  });
});
