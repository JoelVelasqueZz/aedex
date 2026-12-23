import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { routes } from '../app.routes';
import { tokenDePrueba } from '../testing/testing';
import { Bienvenida } from './bienvenida';
import { ciudadanoGuard, rolGuard } from './guards';
import { Sesion } from './sesion';

describe('rolGuard', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient()] }));
  afterEach(() => vi.restoreAllMocks());

  const evaluar = (token: string | null) => {
    TestBed.inject(Sesion).usar(token);
    const r = TestBed.runInInjectionContext(() => rolGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
    return r instanceof UrlTree ? TestBed.inject(Router).serializeUrl(r) : r;
  };

  it.each(['TECNICO', 'SUPERVISOR', 'ADMIN'])('deja pasar al rol %s', (rol) => {
    expect(evaluar(tokenDePrueba(rol))).toBe(true);
  });

  it('manda al login sin sesión', () => {
    expect(evaluar(null)).toBe('/login');
  });

  it('manda al ciudadano a su propia app', () => {
    expect(evaluar(tokenDePrueba('CIUDADANO'))).toBe('/ciudadano');
    expect(evaluar(tokenDePrueba('DESCONOCIDO'))).toBe('/sin-acceso');
  });

  it('con el token vencido pide login solo si hay red', () => {
    const vencido = tokenDePrueba('TECNICO', '7', -10);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    expect(evaluar(vencido)).toBe('/login');
    // Sin señal no se puede volver a entrar: se deja registrar y el envío pedirá login
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(evaluar(vencido)).toBe(true);
  });
});

describe('ciudadanoGuard', () => {
  it('deja pasar al ciudadano, manda al personal de campo a su app y sin sesión al login', () => {
    const evaluar = (token: string | null) => {
      TestBed.inject(Sesion).usar(token);
      const r = TestBed.runInInjectionContext(() => ciudadanoGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
      return r === true ? true : String(r);
    };
    expect(evaluar(tokenDePrueba('CIUDADANO'))).toBe(true);
    expect(evaluar(tokenDePrueba('TECNICO'))).toBe('/ruta');
    expect(evaluar(tokenDePrueba('DESCONOCIDO'))).toBe('/sin-acceso');
    expect(evaluar(null)).toBe('/login');
  });
});

describe('con la sesión abierta no se vuelve a entrar', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient()] }));
  afterEach(() => vi.restoreAllMocks());

  /** Pasa por los guards que la ruta tiene de verdad; el primero que no deja, decide. */
  const abrir = (path: string, token: string | null) => {
    TestBed.inject(Sesion).usar(token);
    for (const guard of routes.find((r) => r.path === path)!.canActivate ?? []) {
      const r = TestBed.runInInjectionContext(() => (guard as typeof rolGuard)({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
      if (r !== true) return String(r);
    }
    return true;
  };

  it.each(['login', 'registro'])('/%s lleva a cada rol a su inicio', (path) => {
    for (const rol of ['TECNICO', 'SUPERVISOR', 'ADMIN']) expect(abrir(path, tokenDePrueba(rol))).toBe('/');
    expect(abrir(path, tokenDePrueba('CIUDADANO'))).toBe('/ciudadano');
    expect(abrir(path, tokenDePrueba('DESCONOCIDO'))).toBe('/sin-acceso');
  });

  it('sin sesión, o con la sesión vencida y señal, la entrada se abre como siempre', async () => {
    await TestBed.inject(Bienvenida).marcar();
    expect(abrir('login', null)).toBe(true);
    expect(abrir('registro', null)).toBe(true);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    expect(abrir('login', tokenDePrueba('TECNICO', '7', -10))).toBe(true);
  });
});
