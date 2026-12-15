import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { token } from '../testing/pruebas';
import { Sesion, decodificarToken } from './sesion';

const ahora = () => Math.floor(Date.now() / 1000);

describe('Sesion', () => {
  let sesion: Sesion;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    sesion = TestBed.inject(Sesion);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => vi.useRealTimers());

  const entrar = async (rol: string) => {
    const r = sesion.entrar('a@b.ec', 'clave');
    const peticion = http.expectOne('http://127.0.0.1:8080/api/auth/login');
    expect(peticion.request.body).toEqual({ email: 'a@b.ec', password: 'clave' });
    peticion.flush({ accessToken: token({ rol }) });
    return r;
  };

  it('lee el id, el rol y el vencimiento del token', () => {
    expect(decodificarToken(token({ sub: '9', rol: 'SUPERVISOR', exp: 123 }))).toEqual({
      id: '9', email: 'a@b.ec', rol: 'SUPERVISOR', exp: 123,
    });
    expect(decodificarToken('basura')).toBeNull();
    expect(decodificarToken(token({ rol: undefined }))).toBeNull();
  });

  it.each(['SUPERVISOR', 'ADMIN'])('%s entra y el token queda solo en memoria', async (rol) => {
    const guardar = vi.spyOn(Storage.prototype, 'setItem');
    expect(await entrar(rol)).toBe(true);
    expect(sesion.usuario()?.rol).toBe(rol);
    expect(sesion.token).toBeTruthy();
    expect(guardar).not.toHaveBeenCalled();
    guardar.mockRestore();
  });

  it.each(['TECNICO', 'CIUDADANO'])('%s no entra: el token se descarta', async (rol) => {
    expect(await entrar(rol)).toBe(false);
    expect(sesion.usuario()).toBeNull();
    expect(sesion.token).toBeNull();
  });

  it('avisa 2 minutos antes y al vencer vuelve al login recordando la pantalla', async () => {
    vi.useFakeTimers();
    const router = TestBed.inject(Router);
    const ir = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/mapa');
    sesion.usar(token({ exp: ahora() + 300 }));
    expect(sesion.porVencer()).toBe(false);

    await vi.advanceTimersByTimeAsync(181_000);
    expect(sesion.porVencer()).toBe(true);
    expect(sesion.usuario()).not.toBeNull();

    await vi.advanceTimersByTimeAsync(120_000);
    expect(sesion.usuario()).toBeNull();
    expect(sesion.porVencer()).toBe(false);
    expect(ir).toHaveBeenCalledWith(['/login'], { queryParams: { volver: '/mapa' } });
  });

  it('cerrar cancela los temporizadores', async () => {
    vi.useFakeTimers();
    const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    sesion.usar(token({ exp: ahora() + 300 }));
    sesion.usar(null);
    await vi.advanceTimersByTimeAsync(400_000);
    expect(ir).not.toHaveBeenCalled();
    expect(sesion.porVencer()).toBe(false);
  });
});
