import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Sesion } from '../../core/sesion';
import { token } from '../../testing/pruebas';
import { SinAcceso } from './sin-acceso';

describe('«Sin acceso»', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] }));
  afterEach(() => sessionStorage.clear());

  const rechazar = async (rol: string) => {
    const entrada = TestBed.inject(Sesion).entrarConGoogle('token-de-google');
    TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/api/auth/google')).flush({ accessToken: token({ rol }) });
    expect(await entrada).toBe(false);
  };
  const ver = async () => {
    const vista = TestBed.createComponent(SinAcceso);
    await vista.whenStable();
    const el = vista.nativeElement as HTMLElement;
    const enlaces = [...el.querySelectorAll('main a')].map((a) => [a.textContent!.trim(), a.getAttribute('href')]);
    return { texto: el.querySelector('main')!.textContent!.replace(/\s+/g, ' '), enlaces, principales: el.querySelectorAll('a.principal') };
  };

  it('a una cuenta de ciudadanía le dice que se usa en la app y la lleva a la vista pública', async () => {
    await rechazar('CIUDADANO');
    const { texto, enlaces, principales } = await ver();
    expect(texto).toContain('Tu cuenta se usa en la app');
    expect(texto).toContain('cuenta de ciudadanía');
    expect(texto).not.toMatch(/rol|inspecciones/);
    expect(enlaces).toEqual([['Volver al inicio', '/'], ['Entrar con otra cuenta', '/login']]);
    expect([...principales].map((a) => a.textContent!.trim())).toEqual(['Volver al inicio']);
    expect(TestBed.inject(Sesion).token).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('a una cuenta técnica no le dice que es de ciudadanía', async () => {
    await rechazar('TECNICO');
    const { texto, enlaces } = await ver();
    expect(texto).not.toContain('Entraste con una cuenta de ciudadanía');
    expect(enlaces.map(([, href]) => href)).toEqual(['/', '/login']);
  });

  it('al recargar ya no se sabe el rol: el texto sirve para las dos', async () => {
    const { texto, enlaces } = await ver();
    expect(texto).toContain('Si tu cuenta es de ciudadanía o de campo, úsala en la app');
    expect(enlaces.map(([, href]) => href)).toEqual(['/', '/login']);
  });

  it('el rol rechazado se olvida al entrar con una cuenta del panel', async () => {
    await rechazar('CIUDADANO');
    TestBed.inject(Sesion).usar(token({ rol: 'SUPERVISOR' }));
    expect((await ver()).texto).toContain('Usuarios es solo para administración');
    expect(TestBed.inject(Sesion).rechazado()).toBeNull();
  });
});
