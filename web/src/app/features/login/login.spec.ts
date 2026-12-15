import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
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

  it('no envía con campos vacíos', async () => {
    await crear();
    el<HTMLButtonElement>('button[type=submit]').click();
    await vista.whenStable();
    api.expectNone('http://127.0.0.1:8080/api/auth/login');
    expect(el('[role=alert]').textContent).toContain('Escribe tu correo y tu contraseña');
  });

  it('la marca muestra la geobase rotulada como simulada, sin pedir nada antes de entrar', async () => {
    await crear();
    const marca = el('.marca').textContent!.replace(/\s+/g, ' ');
    expect(marca).toContain('Vigilancia entomológica · El Oro');
    expect(marca).toContain('SIMULADO');
    expect(marca).toMatch(/barrios ?5/);
    expect(marca).toMatch(/ovitrampas ?25/);
    expect(marca).toMatch(/focos ?12/);
    expect((vista.nativeElement as HTMLElement).querySelectorAll('.barrios path')).toHaveLength(5);
    const nombres = [...(vista.nativeElement as HTMLElement).querySelectorAll('.nombre')].map((n) => n.textContent!.trim());
    expect(nombres).toEqual(['Centro', 'La Providencia', 'Las Brisas', 'El Bosque', 'Puerto Bolívar']);
    api.verify();
  });
});
