import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { Sincronizador } from '../cola/sincronizador';
import { ApiCuenta } from '../core/cuenta';
import { CARGAR_GOOGLE, GOOGLE_NATIVO } from '../core/google';
import { RedireccionGoogle } from '../core/google-redireccion';
import { sesionInterceptor } from '../core/interceptor';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { AjustesPage } from './ajustes.page';
import { DosPasos } from './dos-pasos';

const URL_2F = '/api/auth/me/segundo-factor';
const CODIGOS = ['AAAAA-22222', 'BBBBB-33333', 'CCCCC-44444', 'DDDDD-55555', 'EEEEE-66666', 'FFFFF-77777', 'GGGGG-88888', 'HHHHH-99999', 'JJJJJ-22222', 'KKKKK-33333'];
const ALTA = { secreto: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', uri: 'otpauth://totp/AEDEX:t@test.ec?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=AEDEX' };
const INACTIVA = { disponible: true, activo: false, obligatorio: false };
const ACTIVA = { disponible: true, activo: true, desde: '2026-12-20T15:00:00Z', codigosRestantes: 9, obligatorio: false };

describe('hoja de verificación en dos pasos', () => {
  let http: HttpTestingController;
  const gis = { initialize: vi.fn(), renderButton: vi.fn() };

  const montar = async (estado: object, tienePassword?: boolean) => {
    if (tienePassword !== undefined) {
      const perfil = TestBed.inject(ApiCuenta).cargarNombre();
      http.expectOne({ method: 'GET', url: '/api/auth/me' }).flush({ nombre: 'Ana', tienePassword });
      await perfil;
    }
    const vista = TestBed.createComponent(DosPasos);
    const salida = vi.fn();
    const aLaVista: boolean[] = [];
    vista.componentInstance.sesionCerrada.subscribe(salida);
    vista.componentInstance.codigosALaVista.subscribe((v) => aLaVista.push(v));
    const html = vista.nativeElement as HTMLElement;
    const texto = (e: Element | null = html) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const asentar = async () => {
      await new Promise((listo) => setTimeout(listo));
      await vista.whenStable();
    };
    const responder = async (metodo: 'GET' | 'POST', ruta: string, cuerpo: object, codigo = 200) => {
      await asentar();
      const p = http.expectOne({ method: metodo, url: URL_2F + ruta });
      p.flush(cuerpo, { status: codigo, statusText: 'x' });
      await asentar();
      return p.request;
    };
    const boton = (t: string) => [...html.querySelectorAll('button')].find((b) => texto(b) === t) as HTMLButtonElement;
    const pulsar = async (b: HTMLElement) => {
      b.click();
      await asentar();
    };
    /** Los campos de texto, en el orden en que salen. */
    const escribir = async (...valores: string[]) => {
      const campos = [...html.querySelectorAll<HTMLInputElement>('input:not([type=checkbox])')];
      valores.forEach((v, i) => {
        campos[i].value = v;
        campos[i].dispatchEvent(new Event('input'));
      });
      await asentar();
    };
    const enviar = () => pulsar(html.querySelector<HTMLButtonElement>('button[type=submit]')!);
    await responder('GET', '', estado);
    return { html, texto, responder, boton, pulsar, escribir, enviar, salida, aLaVista };
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([sesionInterceptor])),
        provideHttpClientTesting(),
        { provide: GOOGLE_NATIVO, useValue: { disponible: false, elegir: vi.fn(), olvidar: vi.fn(async () => undefined) } },
        { provide: CARGAR_GOOGLE, useValue: async () => gis },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba('SUPERVISOR', '9'));
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });
  afterEach(() => vi.restoreAllMocks());

  it('activarla: contraseña, QR y clave, código, y los códigos una sola vez sin poder cerrar la hoja', async () => {
    const m = await montar(INACTIVA);
    await m.escribir('clave-123');
    await m.enviar();
    expect((await m.responder('POST', '/alta', ALTA)).body).toEqual({ password: 'clave-123' });
    expect(m.html.querySelector('svg.qr path')).toBeTruthy();
    expect(m.texto()).toContain('JBSW Y3DP EHPK 3PXP');
    await m.escribir('123 456');
    await m.enviar();
    expect((await m.responder('POST', '/confirmar', { codigosRecuperacion: CODIGOS })).body).toEqual({ codigo: '123456' });
    expect(m.html.querySelectorAll('.codigos li')).toHaveLength(10);
    expect(m.aLaVista.at(-1)).toBe(true);
    await m.pulsar(m.html.querySelector<HTMLInputElement>('#guardados')!);
    await m.pulsar(m.boton('Continuar'));
    await m.responder('GET', '', ACTIVA);
    expect(m.aLaVista.at(-1)).toBe(false);
    expect(m.texto()).toContain('Activada desde el 20 de diciembre de 2026');
    expect(m.texto()).not.toContain('AAAAA-22222');
  });

  it('una contraseña errada se explica y la sesión sigue', async () => {
    const m = await montar(INACTIVA);
    await m.escribir('mala');
    await m.enviar();
    await m.responder('POST', '/alta', { detail: 'Contraseña incorrecta' }, 403);
    expect(m.texto(m.html.querySelector('[role=alert]'))).toContain('Contraseña incorrecta');
    expect(TestBed.inject(Sesion).token).toBeTruthy();
  });

  it('desactivar con un código de recuperación', async () => {
    const m = await montar(ACTIVA);
    await m.pulsar(m.boton('Desactivar'));
    await m.pulsar(m.boton('Usar un código de recuperación'));
    await m.escribir('clave-123', 'AAAAA-22222');
    await m.enviar();
    expect((await m.responder('POST', '/desactivar', { activo: false, sesionCerrada: false })).body).toEqual({ password: 'clave-123', recuperacion: 'AAAAA-22222' });
    await m.responder('GET', '', INACTIVA);
    expect(m.texto()).toContain('Verificación desactivada');
  });

  it('si su rol la exige, desactivar cierra la sesión del teléfono', async () => {
    const m = await montar({ ...ACTIVA, obligatorio: true });
    await m.pulsar(m.boton('Desactivar'));
    expect(m.texto()).toContain('cerrará tu sesión');
    await m.escribir('clave-123', '123456');
    await m.enviar();
    await m.responder('POST', '/desactivar', { activo: false, sesionCerrada: true });
    await vi.waitFor(() => expect(m.salida).toHaveBeenCalled());
    expect(TestBed.inject(Sesion).token).toBeNull();
    expect(TestBed.inject(Sesion).expirada()).toBe(true);
  });

  it('códigos nuevos con contraseña y código', async () => {
    const m = await montar(ACTIVA);
    await m.pulsar(m.boton('Nuevos códigos'));
    expect(m.texto()).toContain('dejarán de servir');
    await m.escribir('clave-123', '123456');
    await m.enviar();
    expect((await m.responder('POST', '/codigos', { codigosRecuperacion: CODIGOS })).body).toEqual({ password: 'clave-123', codigo: '123456' });
    expect(m.html.querySelectorAll('.codigos li')).toHaveLength(10);
  });

  describe('cuenta que entra solo con Google', () => {
    beforeEach(() => void gis.initialize.mockClear());
    /** Google devuelve el token de la cuenta elegida, una vez dibujado su botón. */
    const elegirCuenta = async (token: string) => {
      const antes = gis.initialize.mock.calls.length;
      await vi.waitFor(() => http.expectOne('/api/auth/google/inicio').flush({ activo: true, clientId: 'c', nonce: 'n' }));
      await vi.waitFor(() => expect(gis.initialize.mock.calls.length).toBeGreaterThan(antes));
      gis.initialize.mock.calls.at(-1)![0].callback({ credential: token });
    };

    it('la activa confirmando con Google, sin que se le pida contraseña', async () => {
      const m = await montar(INACTIVA, false);
      expect(m.html.querySelector('input[type=password]')).toBeNull();
      expect(m.texto()).toContain('confirma con tu cuenta de Google');
      expect(m.texto()).not.toContain('Además de la contraseña');
      expect(m.html.querySelector('button[type=submit]')).toBeNull();
      await elegirCuenta('g-1');
      expect((await m.responder('POST', '/alta', ALTA)).body).toEqual({ googleToken: 'g-1' });
      expect(m.html.querySelector('svg.qr path')).toBeTruthy();
    });

    it('para códigos nuevos y para desactivar escribe el código y elige su cuenta', async () => {
      const m = await montar(ACTIVA, false);
      await m.pulsar(m.boton('Nuevos códigos'));
      expect(m.html.querySelector('input[type=password]')).toBeNull();
      await m.escribir('123 456');
      await elegirCuenta('g-2');
      expect((await m.responder('POST', '/codigos', { codigosRecuperacion: CODIGOS })).body).toEqual({ googleToken: 'g-2', codigo: '123456' });
      await m.pulsar(m.html.querySelector<HTMLInputElement>('#guardados')!);
      await m.pulsar(m.boton('Continuar'));
      await m.responder('GET', '', ACTIVA);
      await m.pulsar(m.boton('Desactivar'));
      await m.escribir('654321');
      await elegirCuenta('g-3');
      expect((await m.responder('POST', '/desactivar', { activo: false, sesionCerrada: false })).body).toEqual({ googleToken: 'g-3', codigo: '654321' });
    });

    it('sin el código no envía nada; después usa la cuenta ya elegida, sin repetir Google', async () => {
      const m = await montar(ACTIVA, false);
      await m.pulsar(m.boton('Desactivar'));
      await elegirCuenta('g-4');
      await new Promise((listo) => setTimeout(listo));
      expect(m.texto(m.html.querySelector('[role=alert]'))).toContain('Escribe el código');
      http.expectNone(URL_2F + '/desactivar');
      await m.escribir('654321');
      await m.enviar();
      expect((await m.responder('POST', '/desactivar', { detail: 'Código incorrecto' }, 403)).body).toEqual({ googleToken: 'g-4', codigo: '654321' });
      // El servidor no gasta el token por un código mal escrito
      await m.escribir('111111');
      await m.enviar();
      expect((await m.responder('POST', '/desactivar', { activo: false, sesionCerrada: false })).body).toEqual({ googleToken: 'g-4', codigo: '111111' });
    });

    it('con otra cuenta de Google lo explica y deja elegir de nuevo', async () => {
      const m = await montar(INACTIVA, false);
      await elegirCuenta('ajena');
      await m.responder('POST', '/alta', { codigo: 'OTRA_CUENTA_GOOGLE', detail: 'Esa no es la cuenta de Google con la que entras' }, 403);
      expect(m.texto(m.html.querySelector('[role=alert]'))).toContain('Esa no es la cuenta de Google');
      await elegirCuenta('g-5');
      expect((await m.responder('POST', '/alta', ALTA)).body).toEqual({ googleToken: 'g-5' });
    });

    it('en la app de la pantalla de inicio del iPhone lo manda a Safari', async () => {
      Object.defineProperty(TestBed.inject(RedireccionGoogle), 'aplica', { value: true });
      const m = await montar(INACTIVA, false);
      expect(m.texto()).toContain('Abre AEDEX en Safari');
      expect(m.html.querySelector('app-boton-google')).toBeNull();
    });

    it('quien tiene contraseña la sigue escribiendo, aunque también use Google', async () => {
      const m = await montar(INACTIVA, true);
      expect(m.html.querySelector('input[type=password]')).toBeTruthy();
      expect(m.html.querySelector('app-boton-google')).toBeNull();
    });
  });

  it('si el servidor no la tiene configurada, no ofrece activarla', async () => {
    const m = await montar({ disponible: false, activo: false, obligatorio: false });
    expect(m.texto()).toContain('No está disponible en este servidor');
    expect(m.html.querySelector('input')).toBeNull();
  });
});

describe('«Más»: la verificación en dos pasos', () => {
  it.each([['SUPERVISOR', true], ['ADMIN', true], ['TECNICO', false], ['CIUDADANO', false]])('%s: la ve = %s', async (rol, visible) => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigateByUrl: vi.fn() } },
        { provide: ApiCuenta, useValue: { cargarNombre: vi.fn(), nombre: () => '', sinPassword: () => false } },
        { provide: AlertController, useValue: {} },
        { provide: Sincronizador, useValue: { pendientes: () => 0, rechazadas: () => 0, ultimoEnvio: () => 0, enviando: () => 0 } },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba(rol, '9'));
    const vista = TestBed.createComponent(AjustesPage);
    await vista.whenStable();
    const titulos = [...(vista.nativeElement as HTMLElement).querySelectorAll('.ui-fila__titulo')].map((e) => e.textContent);
    expect(titulos.includes('Verificación en dos pasos')).toBe(visible);
  });
});
