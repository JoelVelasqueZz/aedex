import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BotonGoogle } from '../componentes/boton-google';
import { EliminarConGoogle } from '../cuenta/eliminar-con-google';
import { RedireccionGoogle, capturarVuelta, tomarVuelta } from './google-redireccion';

/** Lo que `capturarVuelta` mira de la ventana. */
function ventana(url: string) {
  const u = new URL(url, 'https://app.ejemplo');
  return {
    location: { pathname: u.pathname, hash: u.hash },
    localStorage,
    history: { replaceState: vi.fn() },
  } as unknown as Window & { history: { replaceState: ReturnType<typeof vi.fn> } };
}

/** Sale hacia Google y devuelve la dirección pedida. */
function salida(): URL {
  const redireccion = TestBed.inject(RedireccionGoogle);
  let url = '';
  redireccion.salirA = (u) => (url = u);
  redireccion.ir('cliente.apps', 'nonce-1');
  return new URL(url);
}

describe('Google por redirección (app en la pantalla de inicio del iPhone)', () => {
  beforeEach(() => {
    localStorage.clear();
    tomarVuelta();
  });

  it('pide solo el token de identidad, con nonce, estado y vuelta a /google', () => {
    const p = salida().searchParams;
    expect(p.get('response_type')).toBe('id_token');
    expect(p.get('nonce')).toBe('nonce-1');
    expect(p.get('redirect_uri')).toBe(`${location.origin}/google`);
    expect(p.get('state')).toHaveLength(32);
  });

  it('a la vuelta toma el token una sola vez y lo saca de la URL', () => {
    const estado = salida().searchParams.get('state');
    const v = ventana(`/google#state=${estado}&id_token=abc`);
    capturarVuelta(v);
    expect(v.history.replaceState).toHaveBeenCalledWith(null, '', '/login');
    expect(tomarVuelta()).toEqual({ token: 'abc' });
    expect(tomarVuelta()).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it.each([
    ['con otro estado', '/google#state=ajeno&id_token=abc'],
    ['sin haber salido desde aquí', '/google#id_token=abc'],
  ])('no acepta un token %s', (_caso, url) => {
    salida();
    capturarVuelta(ventana(url));
    expect(tomarVuelta()).toEqual({ motivo: expect.stringContaining('correo') });
  });

  it('cancelar en Google no es un error', () => {
    const estado = salida().searchParams.get('state');
    capturarVuelta(ventana(`/google#state=${estado}&error=access_denied`));
    expect(tomarVuelta()).toBeNull();
  });

  it('en otra ruta no hace nada', () => {
    const v = ventana('/login#id_token=abc');
    capturarVuelta(v);
    expect(v.history.replaceState).not.toHaveBeenCalled();
    expect(tomarVuelta()).toBeNull();
  });

  describe('el botón', () => {
    const montar = (permitida: boolean) => {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      Object.assign(TestBed.inject(RedireccionGoogle), { aplica: true, permitida });
      const f = TestBed.createComponent(BotonGoogle);
      f.detectChanges();
      return f;
    };
    const responder = () =>
      TestBed.inject(HttpTestingController).expectOne('/api/auth/google/inicio').flush({ activo: true, clientId: 'cliente.apps', nonce: 'n' });

    it('es el propio y sale hacia Google al tocarlo', async () => {
      const f = montar(true);
      const salir = vi.fn();
      TestBed.inject(RedireccionGoogle).salirA = salir;
      const listo = f.componentInstance.preparar();
      responder();
      await listo;
      f.detectChanges();
      (f.nativeElement as HTMLElement).querySelector('button')!.click();
      responder();
      await vi.waitFor(() => expect(salir).toHaveBeenCalledWith(expect.stringContaining('response_type=id_token')));
    });

    it('apagado, lo explica en vez de dejar un botón que no hace nada', async () => {
      const f = montar(false);
      const listo = f.componentInstance.preparar();
      responder();
      await listo;
      f.detectChanges();
      const html = f.nativeElement as HTMLElement;
      expect(html.querySelector('button')).toBeNull();
      expect(html.textContent).toContain('Safari');
    });
  });

  it('eliminar la cuenta desde la app instalada remite a Safari', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    Object.assign(TestBed.inject(RedireccionGoogle), { aplica: true });
    const f = TestBed.createComponent(EliminarConGoogle);
    f.detectChanges();
    const html = f.nativeElement as HTMLElement;
    expect(html.textContent).toContain('Safari');
    expect(html.querySelector('app-boton-google')).toBeNull();
  });
});
