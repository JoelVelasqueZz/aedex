import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AltaUsuario } from './alta-usuario';

describe('Usuarios (alta, solo ADMIN)', () => {
  const preparar = async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const vista = TestBed.createComponent(AltaUsuario);
    await vista.whenStable();
    const el = vista.nativeElement as HTMLElement;
    const poner = (id: string, valor: string) => {
      const campo = el.querySelector<HTMLInputElement>(`#${id}`)!;
      campo.value = valor;
      campo.dispatchEvent(new Event(campo.tagName === 'SELECT' ? 'change' : 'input'));
    };
    const enviar = async (estado: number, clave = 'clave-123456') => {
      poner('nombre', 'Ana');
      poner('email', 'ana@test.ec');
      poner('password', clave);
      poner('rol', 'SUPERVISOR');
      el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      const api = TestBed.inject(HttpTestingController);
      if (estado) {
        const p = api.expectOne('http://127.0.0.1:8080/api/auth/users');
        expect(p.request.body).toEqual({ nombre: 'Ana', email: 'ana@test.ec', password: clave, rol: 'SUPERVISOR' });
        p.flush({ id: 5, nombre: 'Ana', rol: 'SUPERVISOR' }, { status: estado, statusText: 'x' });
      } else {
        api.expectNone('http://127.0.0.1:8080/api/auth/users');
      }
      await vista.whenStable();
    };
    return { el, enviar };
  };

  it('ofrece los roles de operación, sin ciudadano', async () => {
    const { el } = await preparar();
    expect([...el.querySelectorAll('#rol option')].map((o) => (o as HTMLOptionElement).value)).toEqual([
      'TECNICO', 'SUPERVISOR', 'ADMIN',
    ]);
  });

  it('crea el usuario, lo confirma y vacía el formulario', async () => {
    const { el, enviar } = await preparar();
    await enviar(201);
    expect(el.querySelector('[role=status]')!.textContent).toContain('Ana');
    expect(el.querySelector<HTMLInputElement>('#password')!.value).toBe('');
  });

  it('explica el correo repetido', async () => {
    const { el, enviar } = await preparar();
    await enviar(409);
    expect(el.querySelector('[role=alert]')!.textContent).toContain('ya está registrado');
  });

  it('no envía una contraseña de menos de 8 caracteres', async () => {
    const { el, enviar } = await preparar();
    await enviar(0, 'corta');
    expect(el.querySelector('[role=alert]')!.textContent).toContain('8');
  });
});
