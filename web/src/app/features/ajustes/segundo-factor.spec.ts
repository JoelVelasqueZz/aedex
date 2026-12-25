import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { sesionInterceptor } from '../../core/interceptor';
import { Sesion } from '../../core/sesion';
import { token } from '../../testing/pruebas';
import { Ajustes } from './ajustes';

const URL = 'http://127.0.0.1:8080/api/auth/me/segundo-factor';
const CODIGOS = ['AAAAA-22222', 'BBBBB-33333', 'CCCCC-44444', 'DDDDD-55555', 'EEEEE-66666', 'FFFFF-77777', 'GGGGG-88888', 'HHHHH-99999', 'JJJJJ-22222', 'KKKKK-33333'];
const ALTA = { secreto: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', uri: 'otpauth://totp/AEDEX:a@b.ec?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=AEDEX' };
const INACTIVA = { disponible: true, activo: false, obligatorio: false };
const ACTIVA = { disponible: true, activo: true, desde: '2026-12-20T15:00:00Z', codigosRestantes: 9, obligatorio: false };

describe('Ajustes: verificación en dos pasos', () => {
  let vista: ComponentFixture<Ajustes>;
  let api: HttpTestingController;

  const bloque = () => (vista.nativeElement as HTMLElement).querySelector<HTMLElement>('app-cuenta-segundo-factor')!;
  const el = <T extends HTMLElement = HTMLElement>(s: string) => bloque().querySelector<T>(s) as T;
  const texto = (e: Element | null = bloque()) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const boton = (nombre: string) => [...bloque().querySelectorAll('button')].find((b) => texto(b) === nombre) as HTMLButtonElement;
  const asentar = async () => {
    await new Promise((listo) => setTimeout(listo));
    await vista.whenStable();
  };
  const pulsar = async (b: HTMLElement) => {
    b.click();
    await asentar();
  };
  const escribir = (id: string, valor: string) => {
    el<HTMLInputElement>(`#${id}`).value = valor;
  };
  const enviar = () => el<HTMLButtonElement>('button[type=submit]').click();
  const responder = async (metodo: 'GET' | 'POST', ruta: string, cuerpo: object, estado = 200) => {
    const p = api.expectOne({ method: metodo, url: URL + ruta });
    p.flush(cuerpo, { status: estado, statusText: 'x' });
    await asentar();
    return p.request;
  };
  const abrir = async (estado: object) => {
    await pulsar(boton('Configurar'));
    await responder('GET', '', estado);
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(withInterceptors([sesionInterceptor])), provideHttpClientTesting()] });
    TestBed.inject(Sesion).usar(token({ rol: 'SUPERVISOR' }));
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Ajustes);
    await vista.whenStable();
  });

  afterEach(() => {
    TestBed.inject(Sesion).usar(null);
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('va justo debajo de «Perfil» y no pide nada hasta que se abre', () => {
    expect(bloque().closest('.continuacion')!.previousElementSibling!.id).toBe('cuenta');
    expect(bloque().querySelector('h2')).toBeNull();
    api.verify();
  });

  it('activarla pide la contraseña, muestra QR y clave, y los códigos una sola vez', async () => {
    await abrir(INACTIVA);
    expect(el('label[for=dos-password]')).toBeTruthy();
    escribir('dos-password', 'clave-123');
    enviar();
    expect((await responder('POST', '/alta', ALTA)).body).toEqual({ password: 'clave-123' });
    expect(el('svg.qr path')).toBeTruthy();
    expect(texto()).toContain('JBSW Y3DP EHPK 3PXP');
    const campo = el<HTMLInputElement>('#dos-codigo');
    expect(campo.getAttribute('inputmode')).toBe('numeric');
    expect(campo.getAttribute('autocomplete')).toBe('one-time-code');
    escribir('dos-codigo', '123 456');
    enviar();
    expect((await responder('POST', '/confirmar', { codigosRecuperacion: CODIGOS })).body).toEqual({ codigo: '123456' });
    expect(bloque().querySelectorAll('.codigos li')).toHaveLength(10);
    expect(texto()).not.toContain('JBSW');
    expect(boton('Cerrar')).toBeUndefined();
    // Ya está activa: el encabezado no puede seguir diciendo lo contrario
    expect(texto()).not.toContain('Desactivada');
    await pulsar(el('#guardados'));
    await pulsar(boton('Continuar'));
    await responder('GET', '', { ...ACTIVA, codigosRestantes: 10 });
    expect(texto()).toContain('Activada desde el 20 de diciembre de 2026');
    expect(texto()).toContain('sin usar: 10');
    expect(texto()).not.toContain('AAAAA-22222');
  });

  it('una contraseña errada lo dice y la sesión sigue', async () => {
    await abrir(INACTIVA);
    escribir('dos-password', 'mala');
    enviar();
    await responder('POST', '/alta', { detail: 'Contraseña incorrecta' }, 403);
    expect(texto(el('[role=alert]'))).toContain('Contraseña incorrecta');
    expect(TestBed.inject(Sesion).token).toBeTruthy();
  });

  it('desactivar pide contraseña y código, y admite uno de recuperación', async () => {
    await abrir(ACTIVA);
    await pulsar(boton('Desactivar'));
    await pulsar(boton('Usar un código de recuperación'));
    escribir('dos-password', 'clave-123');
    escribir('dos-recuperacion', 'AAAAA-22222');
    enviar();
    expect((await responder('POST', '/desactivar', { activo: false, sesionCerrada: false })).body).toEqual({ password: 'clave-123', recuperacion: 'AAAAA-22222' });
    await responder('GET', '', INACTIVA);
    expect(texto(el('[role=status]'))).toContain('Verificación desactivada');
  });

  it('si su rol la exige, desactivar cierra la sesión y lleva al ingreso', async () => {
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await abrir({ ...ACTIVA, obligatorio: true });
    await pulsar(boton('Desactivar'));
    expect(texto()).toContain('cerrará tu sesión');
    escribir('dos-password', 'clave-123');
    escribir('dos-codigo', '123456');
    enviar();
    await responder('POST', '/desactivar', { activo: false, sesionCerrada: true });
    expect(TestBed.inject(Sesion).token).toBeNull();
    expect(navegar).toHaveBeenCalledWith(['/login'], expect.anything());
  });

  it('los códigos nuevos sustituyen a los anteriores', async () => {
    await abrir(ACTIVA);
    await pulsar(boton('Nuevos códigos'));
    expect(texto()).toContain('dejarán de servir');
    escribir('dos-password', 'clave-123');
    escribir('dos-codigo', '123456');
    enviar();
    expect((await responder('POST', '/codigos', { codigosRecuperacion: CODIGOS })).body).toEqual({ password: 'clave-123', codigo: '123456' });
    expect(bloque().querySelectorAll('.codigos li')).toHaveLength(10);
  });

  it('el bloqueo dice cuánto esperar', async () => {
    await abrir(ACTIVA);
    await pulsar(boton('Desactivar'));
    escribir('dos-password', 'clave-123');
    escribir('dos-codigo', '000000');
    enviar();
    await responder('POST', '/desactivar', { codigo: 'DEMASIADOS_INTENTOS', detail: 'Demasiados intentos. Espera 15 min' }, 429);
    expect(texto(el('[role=alert]'))).toContain('Espera 15 min');
  });

  it('si el servidor no la tiene configurada, lo dice y no ofrece activarla', async () => {
    await abrir({ disponible: false, activo: false, obligatorio: false });
    expect(texto()).toContain('No está disponible en este servidor');
    expect(el('#dos-password')).toBeNull();
  });

  it('cada campo que aparece tiene su etiqueta', async () => {
    await abrir(ACTIVA);
    await pulsar(boton('Desactivar'));
    for (const c of bloque().querySelectorAll('input')) expect(el(`label[for="${c.id}"]`)).toBeTruthy();
  });
});
