import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { tokenDePrueba } from '../testing/testing';
import { Bienvenida } from './bienvenida';
import { bienvenidaGuard, sesionGuard } from './guards';
import { Sesion } from './sesion';

describe('Bienvenida', () => {
  beforeEach(async () => {
    await Preferences.remove({ key: 'bienvenida-vista' });
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  const ir = (guardia: typeof bienvenidaGuard) => TestBed.runInInjectionContext(() => guardia({} as never, {} as never));

  it('la primera vez manda a la bienvenida antes del login', () => {
    const r = ir(bienvenidaGuard) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(r)).toBe('/bienvenida');
  });

  it('una vez vista, deja entrar al login, también tras reiniciar', async () => {
    await TestBed.inject(Bienvenida).marcar();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    await TestBed.inject(Bienvenida).cargar();
    expect(ir(bienvenidaGuard)).toBe(true);
  });

  it('la bandeja de avisos pide sesión, de cualquier rol', () => {
    const r = ir(sesionGuard) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(r)).toBe('/login');
    TestBed.inject(Sesion).usar(tokenDePrueba('CIUDADANO'));
    expect(ir(sesionGuard)).toBe(true);
  });
});
