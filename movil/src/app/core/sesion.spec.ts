import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { tokenDePrueba } from '../testing/testing';
import { Preferences } from '@capacitor/preferences';
import { almacenSeguro } from './almacen-seguro';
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

  describe('token en el almacén seguro', () => {
    const nueva = () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      return TestBed.inject(Sesion);
    };

    it('pasa el token antiguo de Preferences al almacén seguro y lo borra de Preferences', async () => {
      const token = tokenDePrueba();
      await Preferences.set({ key: 'token', value: token });
      const sesion = nueva();
      await sesion.cargar();
      expect(sesion.token).toBe(token);
      expect(await almacenSeguro.leer('token')).toBe(token);
      expect((await Preferences.get({ key: 'token' })).value).toBeNull();
    });

    it('si el almacén seguro falla, descarta el token sin cifrar y pide entrar de nuevo', async () => {
      await Preferences.set({ key: 'token', value: tokenDePrueba() });
      vi.spyOn(almacenSeguro, 'guardar').mockRejectedValue(new Error('keystore'));
      const sesion = nueva();
      await sesion.cargar();
      expect(sesion.usuario()).toBeNull();
      expect((await Preferences.get({ key: 'token' })).value).toBeNull();
      vi.restoreAllMocks();
    });

    it('si la migración quedó a medias (ya en el almacén y aún en Preferences), usa el seguro y limpia', async () => {
      const seguro = tokenDePrueba('TECNICO', '7');
      await almacenSeguro.guardar('token', seguro);
      await Preferences.set({ key: 'token', value: tokenDePrueba('TECNICO', '99') });
      const sesion = nueva();
      await sesion.cargar();
      expect(sesion.usuario()?.id).toBe('7');
      expect((await Preferences.get({ key: 'token' })).value).toBeNull();
    });

    it('al salir borra el token de los dos sitios', async () => {
      const sesion = nueva();
      await almacenSeguro.guardar('token', tokenDePrueba());
      await Preferences.set({ key: 'token', value: tokenDePrueba() });
      await sesion.cargar();
      await sesion.salir();
      expect(await almacenSeguro.leer('token')).toBeNull();
      expect((await Preferences.get({ key: 'token' })).value).toBeNull();
    });

    it('si el almacén seguro falla al entrar, la sesión sigue en memoria', async () => {
      vi.spyOn(almacenSeguro, 'guardar').mockRejectedValue(new Error('keystore'));
      const sesion = nueva();
      const entrada = sesion.entrar('tecnico@test.ec', 'x');
      TestBed.inject(HttpTestingController).expectOne('/api/auth/login').flush({ accessToken: tokenDePrueba() });
      await entrada;
      expect(sesion.usuario()?.rol).toBe('TECNICO');
      vi.restoreAllMocks();
    });
  });
});
