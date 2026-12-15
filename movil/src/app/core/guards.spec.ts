import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { tokenDePrueba } from '../testing/testing';
import { rolGuard } from './guards';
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

  it('avisa al ciudadano de que no tiene acceso', () => {
    expect(evaluar(tokenDePrueba('CIUDADANO'))).toBe('/sin-acceso');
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
