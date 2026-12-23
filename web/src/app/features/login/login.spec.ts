import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Sesion } from '../../core/sesion';
import { token } from '../../testing/pruebas';
import { Login } from './login';

describe('Login', () => {
  let vista: ComponentFixture<Login>;
  let api: HttpTestingController;
  let destino: ReturnType<typeof vi.spyOn>;

  const crear = async (volver?: string) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    destino = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Login);
    if (volver !== undefined) vista.componentRef.setInput('volver', volver);
    await vista.whenStable();
  };
  const el = <T extends Element>(s: string) => (vista.nativeElement as HTMLElement).querySelector<T & HTMLElement>(s)!;
  const enviar = async (estado: number, cuerpo: object) => {
    for (const [id, valor] of [['email', 'a@b.ec'], ['password', 'clave-123']]) {
      const campo = el<HTMLInputElement>(`#${id}`) as HTMLInputElement;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
    }
    el<HTMLButtonElement>('button[type=submit]').click();
    api.expectOne('http://127.0.0.1:8080/api/auth/login').flush(cuerpo, { status: estado, statusText: 'x' });
    await vista.whenStable();
  };

  it('cada campo tiene su etiqueta', async () => {
    await crear();
    expect(el('label[for=email]').textContent).toContain('Correo');
    expect(el('label[for=password]').textContent).toContain('Contraseña');
  });

  it('entra y vuelve a la pantalla de la que venía', async () => {
    await crear('/mapa');
    await enviar(200, { accessToken: token() });
    expect(destino).toHaveBeenCalledWith('/mapa');
  });

  it.each(['//malo.example', 'https://malo.example'])('no sigue un destino externo (%s)', async (volver) => {
    await crear(volver);
    await enviar(200, { accessToken: token() });
    expect(destino).toHaveBeenCalledWith('/');
  });

  it('un TECNICO va a «Sin acceso»', async () => {
    await crear('/mapa');
    await enviar(200, { accessToken: token({ rol: 'TECNICO' }) });
    expect(destino).toHaveBeenCalledWith('/sin-acceso');
  });

  it.each([
    [401, 'Correo o contraseña incorrectos'],
    [429, 'Demasiados intentos'],
    [503, 'No se pudo conectar'],
  ])('con %i muestra «%s» como alerta', async (estado, mensaje) => {
    await crear();
    await enviar(estado, {});
    expect(el('[role=alert]').textContent).toContain(mensaje);
    expect(destino).not.toHaveBeenCalled();
  });

  it('una cuenta desactivada lo dice, sin culpar a la contraseña', async () => {
    await crear();
    await enviar(403, { detail: 'Tu cuenta está desactivada' });
    expect(el('[role=alert]').textContent).toContain('Tu cuenta está desactivada. Habla con administración.');
  });

  it('tras un corte explica por qué hay que entrar otra vez, hasta que se entra', async () => {
    await crear();
    expect(el('[role=status]')).toBeNull();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(Sesion).expirar('Tu cuenta cambió. Entra de nuevo.');
    await vista.whenStable();
    expect(el('[role=status]').textContent).toContain('Tu cuenta cambió. Entra de nuevo.');
    await enviar(200, { accessToken: token() });
    expect(TestBed.inject(Sesion).motivo()).toBe('');
  });

  it('no envía con campos vacíos', async () => {
    await crear();
    el<HTMLButtonElement>('button[type=submit]').click();
    await vista.whenStable();
    api.expectNone('http://127.0.0.1:8080/api/auth/login');
    expect(el('[role=alert]').textContent).toContain('Escribe tu correo y tu contraseña');
  });

  it('la portada dice qué es y de quién es el relieve, y no pide nada a la API antes de entrar', async () => {
    await crear();
    expect(el('.marca').textContent).toContain('Vigilancia del dengue en El Oro');
    expect(el('.legal').textContent).toContain('Copernicus DEM');
    expect(el('.legal').textContent).toContain('INEC');
    // Es un relieve: no enseña barrios, focos ni ninguna otra cifra del sistema
    expect((vista.nativeElement as HTMLElement).textContent).not.toMatch(/\d+\s*(focos|ovitrampas|barrios)|(focos|ovitrampas|barrios)\s*\d+/);
    api.verify();
  });

  it('sin 3D queda la imagen fija del mismo relieve y se puede entrar igual', async () => {
    await crear();
    expect(el<HTMLImageElement>('app-relieve img').getAttribute('src')).toBe('relieve/entrada.webp');
    expect(el('app-relieve canvas')).toBeNull();
    await enviar(200, { accessToken: token() });
    expect(destino).toHaveBeenCalledWith('/');
  });

  it('«Mostrar» enseña la contraseña, y «Ocultar» la vuelve a tapar', async () => {
    await crear();
    const [clave, boton] = [el<HTMLInputElement>('#password') as HTMLInputElement, el<HTMLButtonElement>('.mostrar')];
    expect(clave.type).toBe('password');
    boton.click();
    await vista.whenStable();
    expect(clave.type).toBe('text');
    expect(boton.textContent).toContain('Ocultar');
    expect(boton.getAttribute('aria-pressed')).toBe('true');
    boton.click();
    await vista.whenStable();
    expect(clave.type).toBe('password');
  });
});
