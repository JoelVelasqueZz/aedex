import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { descargas } from '../../core/csv';
import { CARGAR_GOOGLE } from '../../core/google';
import { sesionInterceptor } from '../../core/interceptor';
import { Sesion } from '../../core/sesion';
import { token } from '../../testing/pruebas';
import { Login } from './login';

const API = 'http://127.0.0.1:8080/api/auth';
const CODIGOS = ['AAAAA-22222', 'BBBBB-33333', 'CCCCC-44444', 'DDDDD-55555', 'EEEEE-66666', 'FFFFF-77777', 'GGGGG-88888', 'HHHHH-99999', 'JJJJJ-22222', 'KKKKK-33333'];
const RETO = { detail: 'x', pendiente: 'ticket-1', venceEnSegundos: 300 };
const ALTA = { secreto: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', uri: 'otpauth://totp/AEDEX:a@b.ec?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=AEDEX' };

describe('Login con verificación en dos pasos', () => {
  let vista: ComponentFixture<Login>;
  let api: HttpTestingController;
  let destino: ReturnType<typeof vi.spyOn>;
  let gis: { initialize: ReturnType<typeof vi.fn>; renderButton: ReturnType<typeof vi.fn> };

  const raiz = () => vista.nativeElement as HTMLElement;
  const el = <T extends HTMLElement = HTMLElement>(s: string) => raiz().querySelector<T>(s) as T;
  const texto = (e: Element | null = raiz()) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const boton = (nombre: string) => [...raiz().querySelectorAll('button')].find((b) => texto(b) === nombre) as HTMLButtonElement;
  const escribir = (id: string, valor: string) => {
    const campo = el<HTMLInputElement>(`#${id}`);
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };
  const pulsar = async (b: HTMLElement) => {
    b.click();
    await vista.whenStable();
  };
  const responder = async (ruta: string, cuerpo: object, estado = 200) => {
    const p = api.expectOne(`${API}${ruta}`);
    p.flush(cuerpo, { status: estado, statusText: 'x' });
    // Lo que sigue a la respuesta ocurre en una tarea posterior
    await new Promise((listo) => setTimeout(listo));
    await vista.whenStable();
    return p.request;
  };
  const formulario = () => el<HTMLFormElement>('form[aria-labelledby=titulo-entrar]');
  const enviar = () => el<HTMLButtonElement>('app-paso-ingreso button[type=submit]').click();
  const conContrasena = async (codigo: 'SEGUNDO_FACTOR' | 'ALTA_SEGUNDO_FACTOR') => {
    escribir('email', 'a@b.ec');
    escribir('password', 'clave-123');
    formulario().querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await responder('/login', { ...RETO, codigo }, 409);
  };

  beforeEach(async () => {
    gis = { initialize: vi.fn(), renderButton: vi.fn((sitio: HTMLElement) => sitio.append('Continuar con Google')) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([sesionInterceptor])),
        provideHttpClientTesting(),
        { provide: CARGAR_GOOGLE, useValue: async () => gis },
      ],
    });
    destino = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Login);
    await responder('/google/inicio', { activo: false }).catch(() => undefined);
  });

  afterEach(() => {
    TestBed.inject(Sesion).usar(null);
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('tras la contraseña pide el código, con teclado numérico, y no hay sesión ni navegación', async () => {
    await conContrasena('SEGUNDO_FACTOR');
    const campo = el<HTMLInputElement>('#codigo');
    expect(campo.getAttribute('inputmode')).toBe('numeric');
    expect(campo.getAttribute('autocomplete')).toBe('one-time-code');
    expect(el('label[for=codigo]')).toBeTruthy();
    expect(formulario().hidden).toBe(true);
    expect(el<HTMLInputElement>('#password').value).toBe('');
    expect(TestBed.inject(Sesion).token).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(destino).not.toHaveBeenCalled();
  });

  it('con el código correcto entra; lo pegado con espacios vale y la petición no lleva token', async () => {
    await conContrasena('SEGUNDO_FACTOR');
    escribir('codigo', ' 123 456 ');
    enviar();
    const peticion = await responder('/segundo-factor', { accessToken: token() });
    expect(peticion.body).toEqual({ pendiente: 'ticket-1', codigo: '123456' });
    expect(peticion.headers.has('Authorization')).toBe(false);
    expect(TestBed.inject(Sesion).token).toBeTruthy();
    expect(destino).toHaveBeenCalledWith('/');
  });

  it('un código errado lo dice y deja reintentar', async () => {
    await conContrasena('SEGUNDO_FACTOR');
    escribir('codigo', '000000');
    enviar();
    await responder('/segundo-factor', { codigo: 'CODIGO_INCORRECTO', detail: 'El código no es correcto' }, 401);
    expect(texto(el('[role=alert]'))).toContain('El código no es correcto');
    expect(el('#codigo')).toBeTruthy();
    expect(destino).not.toHaveBeenCalled();
  });

  it('el bloqueo dice cuánto hay que esperar', async () => {
    await conContrasena('SEGUNDO_FACTOR');
    escribir('codigo', '000000');
    enviar();
    await responder('/segundo-factor', { codigo: 'DEMASIADOS_INTENTOS', detail: 'Demasiados intentos. Espera 15 min', esperaSegundos: 900 }, 429);
    expect(texto(el('[role=alert]'))).toContain('Espera 15 min');
  });

  it('con el teléfono perdido se usa un código de recuperación', async () => {
    await conContrasena('SEGUNDO_FACTOR');
    await pulsar(boton('Usar un código de recuperación'));
    expect(el('#codigo')).toBeNull();
    escribir('recuperacion', 'aaaaa-22222');
    enviar();
    const peticion = await responder('/segundo-factor', { accessToken: token() });
    expect(peticion.body).toEqual({ pendiente: 'ticket-1', recuperacion: 'aaaaa-22222' });
  });

  it('si el ticket venció, vuelve al primer paso y explica por qué', async () => {
    await conContrasena('SEGUNDO_FACTOR');
    escribir('codigo', '123456');
    enviar();
    await responder('/segundo-factor', { codigo: 'PENDIENTE_VENCIDO', detail: 'Se acabó el tiempo para escribir el código. Vuelve a iniciar sesión' }, 401);
    expect(formulario().hidden).toBe(false);
    expect(texto(el('[role=alert]'))).toContain('Vuelve a iniciar sesión');
  });

  it('«Cancelar» vuelve al primer paso sin sesión', async () => {
    await conContrasena('SEGUNDO_FACTOR');
    await pulsar(boton('Cancelar'));
    expect(formulario().hidden).toBe(false);
    expect(raiz().querySelector('[role=alert]')).toBeNull();
  });

  describe('activación obligatoria', () => {
    const activar = async () => {
      await responder('/segundo-factor/alta', ALTA);
      escribir('codigo', '123456');
      enviar();
      return responder('/segundo-factor/alta/confirmar', { accessToken: token(), codigosRecuperacion: CODIGOS });
    };

    it('muestra el QR dibujado aquí y la clave; sin código no hay sesión', async () => {
      await conContrasena('ALTA_SEGUNDO_FACTOR');
      const peticion = await responder('/segundo-factor/alta', ALTA);
      expect(peticion.body).toEqual({ pendiente: 'ticket-1' });
      expect(el('svg.qr path')!.getAttribute('d')!.length).toBeGreaterThan(100);
      expect(raiz().querySelector('img[src*="otpauth"]')).toBeNull();
      expect(texto()).toContain('JBSW Y3DP EHPK 3PXP');
      expect(el('label[for=codigo]')).toBeTruthy();
      expect(TestBed.inject(Sesion).token).toBeNull();
    });

    it('enseña los 10 códigos antes de entrar y solo continúa al marcar «Ya los guardé»', async () => {
      await conContrasena('ALTA_SEGUNDO_FACTOR');
      const peticion = await activar();
      expect(peticion.body).toEqual({ pendiente: 'ticket-1', codigo: '123456' });
      expect(raiz().querySelectorAll('.codigos li')).toHaveLength(10);
      expect(texto()).not.toContain('JBSW Y3DP');
      expect(TestBed.inject(Sesion).token).toBeNull();
      expect(boton('Continuar').disabled).toBe(true);
      await pulsar(el('#guardados'));
      await pulsar(boton('Continuar'));
      expect(TestBed.inject(Sesion).token).toBeTruthy();
      expect(destino).toHaveBeenCalledWith('/');
    });

    it('los códigos se copian y se descargan', async () => {
      const copiado = vi.fn(async () => undefined);
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: copiado } });
      const guardar = vi.spyOn(descargas, 'guardar').mockImplementation(() => undefined);
      try {
        await conContrasena('ALTA_SEGUNDO_FACTOR');
        await activar();
        await pulsar(boton('Copiar'));
        expect(copiado).toHaveBeenCalledWith(CODIGOS.join('\n'));
        await pulsar(boton('Descargar'));
        expect(guardar.mock.calls[0][0]).toBe('aedex-codigos-recuperacion.txt');
        for (const c of CODIGOS) expect(guardar.mock.calls[0][1]).toContain(c);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('un primer código errado no activa nada y se puede repetir', async () => {
      await conContrasena('ALTA_SEGUNDO_FACTOR');
      await responder('/segundo-factor/alta', ALTA);
      escribir('codigo', '000000');
      enviar();
      await responder('/segundo-factor/alta/confirmar', { codigo: 'CODIGO_INCORRECTO', detail: 'El código no es correcto' }, 401);
      expect(texto(el('[role=alert]'))).toContain('El código no es correcto');
      expect(el('svg.qr')).toBeTruthy();
    });
  });

  describe('entrando con Google', () => {
    const googleToken = `x.${btoa(JSON.stringify({ email: 'ana@gmail.com' }))}.y`;
    const elegir = async () => {
      await responder('/google/inicio', { activo: true, clientId: 'cliente', nonce: 'n1' });
      await vi.waitFor(() => expect(gis.initialize).toHaveBeenCalled());
      gis.initialize.mock.calls.at(-1)![0].callback({ credential: googleToken });
    };
    beforeEach(async () => {
      // El primer botón dijo que no estaba activo: se vuelve a crear la pantalla con Google
      vista.destroy();
      vista = TestBed.createComponent(Login);
    });

    it('también pide el código', async () => {
      await elegir();
      await responder('/google', { ...RETO, codigo: 'SEGUNDO_FACTOR' }, 409);
      expect(el('#codigo')).toBeTruthy();
      expect(TestBed.inject(Sesion).token).toBeNull();
    });

    it('y si es obligatorio, lo activa antes de entrar, también al unir la cuenta con contraseña', async () => {
      await elegir();
      await responder('/google', { detail: 'x', codigo: 'CORREO_CON_CUENTA' }, 409);
      escribir('password', 'clave-123');
      formulario().querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      await responder('/google', { ...RETO, codigo: 'ALTA_SEGUNDO_FACTOR' }, 409);
      await responder('/segundo-factor/alta', ALTA);
      expect(el('svg.qr')).toBeTruthy();
      expect(TestBed.inject(Sesion).token).toBeNull();
    });
  });
});
