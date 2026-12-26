import 'fake-indexeddb/auto';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { IDBFactory } from 'fake-indexeddb';
import { CARGAR_GOOGLE, GOOGLE_NATIVO } from '../core/google';
import { sesionInterceptor } from '../core/interceptor';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { LoginPage } from './login.page';

const CODIGOS = ['AAAAA-22222', 'BBBBB-33333', 'CCCCC-44444', 'DDDDD-55555', 'EEEEE-66666', 'FFFFF-77777', 'GGGGG-88888', 'HHHHH-99999', 'JJJJJ-22222', 'KKKKK-33333'];
const RETO = { detail: 'x', pendiente: 'ticket-1', venceEnSegundos: 300 };
const ALTA = { secreto: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', uri: 'otpauth://totp/AEDEX:t@test.ec?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=AEDEX' };
const googleToken = `x.${btoa(JSON.stringify({ email: 'ana@gmail.com' }))}.y`;

describe('entrar con verificación en dos pasos en la app', () => {
  let http: HttpTestingController;
  let gis: { initialize: ReturnType<typeof vi.fn>; renderButton: ReturnType<typeof vi.fn> };
  let navegar: ReturnType<typeof vi.spyOn>;

  const montar = async () => {
    const vista = TestBed.createComponent(LoginPage);
    await vista.whenStable();
    const html = vista.nativeElement as HTMLElement;
    const texto = (e: Element | null = html) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const asentar = async () => {
      await new Promise((listo) => setTimeout(listo));
      await vista.whenStable();
    };
    const boton = (t: string) => [...html.querySelectorAll('button')].find((b) => texto(b) === t) as HTMLButtonElement;
    const pulsar = async (b: HTMLElement) => {
      b.click();
      await asentar();
    };
    const responder = async (ruta: string, cuerpo: object, estado = 200) => {
      await asentar();
      const p = http.expectOne(`/api/auth${ruta}`);
      p.flush(cuerpo, { status: estado, statusText: 'x' });
      await asentar();
      return p.request;
    };
    const campos = () => [...html.querySelectorAll<HTMLInputElement>('app-paso-ingreso input:not([type=checkbox])')];
    const escribir = async (valor: string) => {
      const campo = campos()[0];
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
      await asentar();
    };
    const enviar = () => pulsar(html.querySelector<HTMLButtonElement>('app-paso-ingreso button[type=submit]')!);
    const conContrasena = async (codigo: 'SEGUNDO_FACTOR' | 'ALTA_SEGUNDO_FACTOR') => {
      Object.assign(vista.componentInstance, { email: 't@test.ec', password: 'clave-123' });
      const hecho = vista.componentInstance.entrar();
      await responder('/login', { ...RETO, codigo }, 409);
      await hecho;
      await asentar();
    };
    return { vista, html, texto, boton, pulsar, responder, campos, escribir, enviar, conContrasena, asentar };
  };

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    gis = { initialize: vi.fn(), renderButton: vi.fn((sitio: HTMLElement) => sitio.append('Botón de Google')) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([sesionInterceptor])),
        provideHttpClientTesting(),
        { provide: CARGAR_GOOGLE, useValue: async () => gis },
        { provide: GOOGLE_NATIVO, useValue: { disponible: false, elegir: vi.fn(), olvidar: vi.fn(async () => undefined) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });
  afterEach(() => vi.restoreAllMocks());

  it('tras la contraseña pide el código con teclado numérico, sin sesión', async () => {
    const m = await montar();
    await m.conContrasena('SEGUNDO_FACTOR');
    expect(m.texto()).toContain('Verificación en dos pasos');
    const [campo] = m.campos();
    expect(campo.getAttribute('inputmode')).toBe('numeric');
    expect(campo.getAttribute('autocomplete')).toBe('one-time-code');
    expect(m.html.querySelector('input[type=password]')).toBeNull();
    expect(m.vista.componentInstance.password).toBe('');
    expect(TestBed.inject(Sesion).token).toBeNull();
    expect(navegar).not.toHaveBeenCalled();
  });

  it('con el código correcto entra; lo pegado con espacios vale y la petición no lleva token', async () => {
    const m = await montar();
    await m.conContrasena('SEGUNDO_FACTOR');
    await m.escribir(' 123 456 ');
    await m.enviar();
    const peticion = await m.responder('/segundo-factor', { accessToken: tokenDePrueba('SUPERVISOR') });
    expect(peticion.body).toEqual({ pendiente: 'ticket-1', codigo: '123456' });
    expect(peticion.headers.has('Authorization')).toBe(false);
    // La sesión se guarda en el almacén seguro antes de abrir la app
    await vi.waitFor(() => expect(navegar).toHaveBeenCalledWith('/', { replaceUrl: true }));
    expect(TestBed.inject(Sesion).usuario()?.rol).toBe('SUPERVISOR');
  });

  it('un código errado y el bloqueo se explican', async () => {
    const m = await montar();
    await m.conContrasena('SEGUNDO_FACTOR');
    await m.escribir('000000');
    await m.enviar();
    await m.responder('/segundo-factor', { codigo: 'CODIGO_INCORRECTO', detail: 'El código no es correcto' }, 401);
    expect(m.texto(m.html.querySelector('[role=alert]'))).toContain('El código no es correcto');
    await m.enviar();
    await m.responder('/segundo-factor', { codigo: 'DEMASIADOS_INTENTOS', detail: 'Demasiados intentos. Espera 15 min' }, 429);
    expect(m.texto(m.html.querySelector('[role=alert]'))).toContain('Espera 15 min');
  });

  it('con el teléfono perdido se usa un código de recuperación', async () => {
    const m = await montar();
    await m.conContrasena('SEGUNDO_FACTOR');
    await m.pulsar(m.boton('Usar un código de recuperación'));
    expect(m.texto()).toContain('Código de recuperación');
    await m.escribir('aaaaa-22222');
    await m.enviar();
    const peticion = await m.responder('/segundo-factor', { accessToken: tokenDePrueba('ADMIN') });
    expect(peticion.body).toEqual({ pendiente: 'ticket-1', recuperacion: 'aaaaa-22222' });
  });

  it('si el ticket venció, vuelve al primer paso y lo dice', async () => {
    const m = await montar();
    await m.conContrasena('SEGUNDO_FACTOR');
    await m.escribir('123456');
    await m.enviar();
    await m.responder('/segundo-factor', { codigo: 'PENDIENTE_VENCIDO', detail: 'Se acabó el tiempo para escribir el código. Vuelve a iniciar sesión' }, 401);
    expect(m.html.querySelector('input[type=password]')).toBeTruthy();
    expect(m.texto()).toContain('Vuelve a iniciar sesión');
  });

  it('activación obligatoria: QR y clave, primer código, 10 códigos y solo entonces la sesión', async () => {
    const m = await montar();
    await m.conContrasena('ALTA_SEGUNDO_FACTOR');
    expect((await m.responder('/segundo-factor/alta', ALTA)).body).toEqual({ pendiente: 'ticket-1' });
    expect(m.html.querySelector('svg.qr path')!.getAttribute('d')!.length).toBeGreaterThan(100);
    expect(m.texto()).toContain('JBSW Y3DP EHPK 3PXP');
    await m.escribir('123456');
    await m.enviar();
    await m.responder('/segundo-factor/alta/confirmar', { accessToken: tokenDePrueba('SUPERVISOR'), codigosRecuperacion: CODIGOS });
    expect(m.html.querySelectorAll('.codigos li')).toHaveLength(10);
    expect(TestBed.inject(Sesion).token).toBeNull();
    expect(navegar).not.toHaveBeenCalled();
    expect(m.boton('Continuar').disabled).toBe(true);
    await m.pulsar(m.html.querySelector<HTMLInputElement>('#guardados')!);
    await m.pulsar(m.boton('Continuar'));
    await vi.waitFor(() => expect(navegar).toHaveBeenCalledWith('/', { replaceUrl: true }));
    expect(TestBed.inject(Sesion).usuario()?.rol).toBe('SUPERVISOR');
  });

  describe('con Google', () => {
    const elegir = async (m: Awaited<ReturnType<typeof montar>>) => {
      m.vista.componentInstance.ionViewWillEnter();
      await m.responder('/google/inicio', { activo: true, clientId: 'cliente', nonce: 'n1' });
      await vi.waitFor(() => expect(gis.initialize).toHaveBeenCalled());
      gis.initialize.mock.calls.at(-1)![0].callback({ credential: googleToken });
    };

    it('también pide el código', async () => {
      const m = await montar();
      await elegir(m);
      await m.responder('/google', { ...RETO, codigo: 'SEGUNDO_FACTOR' }, 409);
      await vi.waitFor(() => expect(m.html.querySelector('app-paso-ingreso')).toBeTruthy());
      expect(TestBed.inject(Sesion).token).toBeNull();
    });

    it('obligatoria al unir la cuenta: activa antes de entrar', async () => {
      const m = await montar();
      await elegir(m);
      await m.responder('/google', { detail: 'x', codigo: 'CORREO_CON_CUENTA' }, 409);
      m.vista.componentInstance.claveGoogle = 'clave-123';
      const hecho = m.vista.componentInstance.completarGoogle();
      await m.responder('/google', { ...RETO, codigo: 'ALTA_SEGUNDO_FACTOR' }, 409);
      await hecho;
      await m.responder('/segundo-factor/alta', ALTA);
      expect(m.html.querySelector('svg.qr')).toBeTruthy();
      expect(m.vista.componentInstance.claveGoogle).toBe('');
      expect(TestBed.inject(Sesion).token).toBeNull();
    });
  });
});
