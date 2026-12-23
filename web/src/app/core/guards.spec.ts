import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { SinAcceso } from '../features/sin-acceso/sin-acceso';
import { conSesion, soloAdmin } from './guards';
import { token } from '../testing/pruebas';
import { Sesion } from './sesion';

describe('guardas', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient()] }));

  const correr = (guarda: typeof conSesion, url: string) => {
    const r = TestBed.runInInjectionContext(() =>
      guarda({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );
    return r instanceof UrlTree ? TestBed.inject(Router).serializeUrl(r) : r;
  };
  const como = (claims: Record<string, unknown>) => TestBed.inject(Sesion).usar(token(claims));

  it('sin sesión manda al login y recuerda la ruta', () => {
    expect(correr(conSesion, '/mapa')).toBe('/login?volver=%2Fmapa');
  });

  it('con sesión pasa; con el token vencido no', () => {
    como({ rol: 'SUPERVISOR' });
    expect(correr(conSesion, '/mapa')).toBe(true);
    como({ exp: 1 });
    expect(correr(conSesion, '/mapa')).toContain('/login');
    expect(TestBed.inject(Sesion).usuario()).toBeNull();
  });

  it('usuarios es solo para ADMIN', () => {
    como({ rol: 'SUPERVISOR' });
    expect(correr(soloAdmin, '/usuarios')).toBe('/sin-acceso');
    como({ rol: 'ADMIN' });
    expect(correr(soloAdmin, '/usuarios')).toBe(true);
  });

  it('«Sin acceso» deja volver a quien supervisa y no le dice que el panel no es suyo', () => {
    como({ rol: 'SUPERVISOR' });
    const vista = TestBed.createComponent(SinAcceso);
    vista.detectChanges();
    const el = vista.nativeElement as HTMLElement;
    expect(el.querySelector('p')!.textContent).toContain('Usuarios es solo para administración');
    expect(el.querySelector('.principal')!.textContent).toBe('Volver al Resumen');
    expect(el.querySelector('.principal')!.getAttribute('href')).toBe('/');
  });
});
