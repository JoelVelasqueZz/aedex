import 'fake-indexeddb/auto';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { ApiCuenta } from '../core/cuenta';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones, Pendiente } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Preferencias } from '../core/preferencias';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { AjustesPage } from './ajustes.page';
import { CambiarClave } from './cambiar-clave';

const nada = () => 0;

let respuestaAlerta: { role: string; data?: { values: Record<string, string> } } = { role: 'cancel' };
const cuenta = { renombrar: vi.fn(), cambiarPassword: vi.fn(), eliminarTodo: vi.fn(), cargarNombre: vi.fn() };
const nombre = signal('');
const sinPassword = signal(false);
const irA = vi.fn(async () => true);

function montar(rol: string) {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Router, useValue: { navigateByUrl: irA } },
      { provide: ApiCuenta, useValue: { ...cuenta, nombre, sinPassword } },
      { provide: AlertController, useValue: { create: async () => ({ present: async () => undefined, onDidDismiss: async () => respuestaAlerta }) } },
      { provide: Sincronizador, useValue: { pendientes: () => 2, rechazadas: nada, ultimoEnvio: nada, enviando: nada, propias: async () => [], sincronizar: async () => undefined } },
    ],
  });
  TestBed.inject(Sesion).usar(tokenDePrueba(rol, '9'));
  return TestBed.createComponent(AjustesPage);
}

describe('Más: mis datos y preferencias', () => {
  let archivos: Blob[];

  beforeEach(() => {
    archivos = [];
    respuestaAlerta = { role: 'cancel' };
    Object.values(cuenta).forEach((m) => m.mockReset());
    irA.mockClear();
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => (archivos.push(b as Blob), 'blob:prueba'));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('la ciudadanía descarga su cuenta, sus preferencias y sus reportes, sin credenciales', async () => {
    const f = montar('CIUDADANO');
    const http = TestBed.inject(HttpTestingController);
    const hecho = f.componentInstance.descargarMisDatos();
    await vi.waitFor(() => void http.expectOne('/api/inspecciones/reportes/mios').flush([{ id: 'r1', tipo_criadero: 'TANQUE', estado: 'RECIBIDO' }]));
    await hecho;
    expect(archivos).toHaveLength(1);
    const j = JSON.parse(await archivos[0].text());
    expect(j.cuenta.rol).toBe('CIUDADANO');
    expect(j.mis_reportes).toHaveLength(1);
    expect(j.pendientes_de_envio).toBe(2);
    expect(JSON.stringify(j)).not.toMatch(/firma|Bearer|password/i);
    expect(f.componentInstance.aviso()!.tipo).toBe('ok');
  });

  it('el personal descarga lo suyo sin pedir reportes al servidor', async () => {
    const f = montar('TECNICO');
    await f.componentInstance.descargarMisDatos();
    TestBed.inject(HttpTestingController).verify();
    const j = JSON.parse(await archivos[0].text());
    expect('mis_reportes' in j).toBe(false);
  });

  it('si el servidor falla no se descarga nada y se dice con claridad', async () => {
    const f = montar('CIUDADANO');
    const http = TestBed.inject(HttpTestingController);
    const hecho = f.componentInstance.descargarMisDatos();
    await vi.waitFor(() => void http.expectOne('/api/inspecciones/reportes/mios').flush('x', { status: 500, statusText: 'Error' }));
    await hecho;
    expect(archivos).toHaveLength(0);
    expect(f.componentInstance.aviso()!.tipo).toBe('error');
  });

  it.each([['CIUDADANO', 'Ciudadanía'], ['TECNICO', 'Técnico de campo'], ['SUPERVISOR', 'Supervisión'], ['ADMIN', 'Administración']])(
    '%s ve arriba su nombre, su correo y su rol; sin el nombre, los otros dos',
    async (rol, texto) => {
      const f = montar(rol);
      const cabecera = () => [...(f.nativeElement as HTMLElement).querySelectorAll('.ui-cabecera p')].map((p) => p.textContent!.trim());
      await f.componentInstance.ionViewWillEnter();
      await f.whenStable();
      expect(cuenta.cargarNombre).toHaveBeenCalled();
      expect(cabecera()).toEqual(['tecnico@test.ec', expect.stringContaining(texto)]);
      nombre.set('María Fernanda Ordóñez');
      await f.whenStable();
      expect(cabecera()).toEqual(['María Fernanda Ordóñez', 'tecnico@test.ec', expect.stringContaining(texto)]);
      nombre.set('');
    },
  );

  it('cada rol ve solo sus preferencias', () => {
    expect([montar('CIUDADANO').componentInstance].map((c) => [c.esCiudadano(), c.esTecnico(), c.esSupervision()])[0]).toEqual([true, false, false]);
    TestBed.resetTestingModule();
    expect([montar('TECNICO').componentInstance].map((c) => [c.esCiudadano(), c.esTecnico(), c.esSupervision()])[0]).toEqual([false, true, false]);
    TestBed.resetTestingModule();
    expect([montar('ADMIN').componentInstance].map((c) => [c.esCiudadano(), c.esTecnico(), c.esSupervision()])[0]).toEqual([false, false, true]);
  });

  it('las preferencias se guardan y las lee quien las usa', async () => {
    montar('TECNICO');
    const p = TestBed.inject(Preferencias);
    await p.poner('diasSinLectura', 14);
    await p.poner('estadoBandeja', 'POR_CORREGIR');
    const otra = new (Preferencias as unknown as new () => Preferencias)();
    await otra.cargar();
    expect(otra.diasSinLectura()).toBe(14);
    expect(otra.estadoBandeja()).toBe('POR_CORREGIR');
  });

  describe('cambiar la contraseña', () => {
    const abrir = () => {
      montar('CIUDADANO');
      const f = TestBed.createComponent(CambiarClave);
      f.detectChanges();
      const html = f.nativeElement as HTMLElement;
      const cambiada = vi.fn();
      f.componentInstance.cambiada.subscribe(cambiada);
      const enviar = async (actual: string, nueva: string) => {
        [actual, nueva].forEach((v, i) => {
          const campo = html.querySelectorAll('input')[i];
          campo.value = v;
          campo.dispatchEvent(new Event('input'));
        });
        await f.whenStable();
        html.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
        await f.whenStable();
        return [...html.querySelectorAll('ui-campo')].map((c) => c.querySelector('.ui-campo__error')?.textContent?.trim() ?? '');
      };
      return { f, html, cambiada, enviar };
    };

    it('manda la actual y la nueva; con una corta ni siquiera llama al servidor', async () => {
      const { cambiada, enviar } = abrir();
      expect(await enviar('Actual123', 'corta')).toEqual(['', 'La contraseña nueva debe tener entre 8 y 72 caracteres.']);
      expect(cuenta.cambiarPassword).not.toHaveBeenCalled();
      expect(await enviar('Actual123', 'Nueva12345')).toEqual(['', '']);
      expect(cuenta.cambiarPassword).toHaveBeenCalledWith('Actual123', 'Nueva12345');
      expect(cambiada).toHaveBeenCalledTimes(1);
    });

    it('cada error sale junto a su campo y no se pierde lo escrito', async () => {
      const { html, cambiada, enviar } = abrir();
      expect(await enviar('', '')).toEqual(['Escribe tu contraseña actual.', 'La contraseña nueva debe tener entre 8 y 72 caracteres.']);
      cuenta.cambiarPassword.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
      expect(await enviar('Otra12345', 'Nueva12345')).toEqual(['La contraseña no es correcta.', '']);
      cuenta.cambiarPassword.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      expect(await enviar('Actual123', 'Nueva12345')).toEqual(['', '']);
      expect(html.querySelector('[role=alert]')!.textContent).toContain('No hay conexión');
      expect(html.querySelectorAll('input')[1].value).toBe('Nueva12345');
      expect(cambiada).not.toHaveBeenCalled();
    });

    it('al terminar cierra la hoja y lo confirma', () => {
      const p = montar('CIUDADANO').componentInstance;
      p.clave.set(true);
      p.claveCambiada();
      expect(p.clave()).toBe(false);
      expect(p.aviso()).toEqual({ tipo: 'ok', texto: 'Contraseña cambiada.' });
    });
  });

  it('sin un contacto configurado no manda a escribir a nadie', async () => {
    const f = montar('TECNICO');
    f.detectChanges();
    await f.whenStable();
    expect((f.nativeElement as HTMLElement).textContent).not.toMatch(/equipo AEDEX|Tienes un problema|escribirnos/);
  });

  it('cancelar un diálogo no hace nada', async () => {
    const f = montar('CIUDADANO');
    await f.componentInstance.cambiarNombre();
    await f.componentInstance.eliminarCuenta();
    expect(cuenta.renombrar).not.toHaveBeenCalled();
    expect(cuenta.eliminarTodo).not.toHaveBeenCalled();
  });

  it('eliminar la cuenta pide la contraseña y, si sale bien, vuelve a la entrada', async () => {
    const f = montar('CIUDADANO');
    respuestaAlerta = { role: 'destructive', data: { values: { password: '' } } };
    await f.componentInstance.eliminarCuenta();
    expect(cuenta.eliminarTodo).not.toHaveBeenCalled();

    respuestaAlerta = { role: 'destructive', data: { values: { password: 'Mi-clave-123' } } };
    await f.componentInstance.eliminarCuenta();
    expect(cuenta.eliminarTodo).toHaveBeenCalledWith('Mi-clave-123');
    expect(irA).toHaveBeenCalledWith('/login', { replaceUrl: true });
  });

  it('si el borrado falla se queda en la pantalla, lo dice y deja repetirlo', async () => {
    const f = montar('CIUDADANO');
    cuenta.eliminarTodo.mockRejectedValueOnce(new Error('sin red'));
    respuestaAlerta = { role: 'destructive', data: { values: { password: 'Mi-clave-123' } } };
    await f.componentInstance.eliminarCuenta();
    expect(irA).not.toHaveBeenCalled();
    expect(f.componentInstance.aviso()!.texto).toContain('puedes repetirlo');
  });

  it('no anuncia funciones que no existen: ni filas ni interruptores «Próximamente»', async () => {
    const f = montar('CIUDADANO');
    f.detectChanges();
    f.componentInstance.avanzado.set(true);
    await f.whenStable();
    const html = f.nativeElement as HTMLElement;
    expect(html.textContent).not.toMatch(/Próximamente|avisos push|Estado de mis reportes|Cambio de semáforo/);
    expect(html.querySelector('[disabled]')).toBeNull();
  });

  it.each(['CIUDADANO', 'TECNICO', 'ADMIN'])('a %s le sale «Avanzado» plegado, y al abrirlo está todo', async (rol) => {
    const f = montar(rol);
    f.detectChanges();
    await f.whenStable();
    const html = f.nativeElement as HTMLElement;
    const pliegue = html.querySelector<HTMLButtonElement>('.ui-pliegue')!;
    const titulos = () => [...html.querySelectorAll('h2')].map((h) => h.textContent);
    expect(pliegue.getAttribute('aria-expanded')).toBe('false');
    expect(titulos()).toEqual(['Preferencias', 'Mi cuenta y mis datos', 'Ayuda']);

    pliegue.click();
    await f.whenStable();
    expect(pliegue.getAttribute('aria-expanded')).toBe('true');
    const personal = rol === 'CIUDADANO' ? [] : ['Datos guardados', 'Modo demostración'];
    expect(titulos()).toEqual(['Preferencias', 'Mi cuenta y mis datos', 'Ayuda', 'Movimiento y vibración', 'Envío', 'Permisos', ...personal, 'Diagnóstico']);
  });

  it('solo ciudadanía ve «Eliminar mi cuenta»; el personal ve cómo pedir la baja', async () => {
    const c = montar('CIUDADANO');
    c.detectChanges();
    await c.whenStable();
    expect((c.nativeElement as HTMLElement).textContent).toContain('Eliminar mi cuenta');
    TestBed.resetTestingModule();
    const t = montar('TECNICO');
    t.detectChanges();
    await t.whenStable();
    const texto = (t.nativeElement as HTMLElement).textContent!;
    expect(texto).not.toContain('Eliminar mi cuenta');
    expect(texto).toContain('pide el cambio a quien administra AEDEX');
  });

  describe('fila «Cola»', () => {
    const ver = async (rol: string, sinEnviar: number, conBorrador = false) => {
      const f = montar(rol);
      TestBed.inject(Sincronizador).propias = async () => Array.from({ length: sinEnviar }, () => ({}) as Pendiente);
      if (conBorrador) {
        await TestBed.inject(ColaInspecciones).guardarBorrador({ usuario: '9', objetoId: 'o', nombre: 'OV', actualizado: 1, canal: 'QR', huevos: null, observaciones: '', fotos: [] });
      }
      await f.componentInstance.ionViewWillEnter();
      await f.whenStable();
      return [...(f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('ui-fila')].find((e) => e.querySelector('.ui-fila__titulo')?.textContent === 'Cola');
    };

    it('supervisión la ve si tiene algo guardado, y lleva a la cola', async () => {
      const fila = (await ver('SUPERVISOR', 2, true))!;
      expect(fila.textContent).toContain('2 sin enviar · 1 borrador');
      fila.querySelector('button')!.click();
      expect(irA).toHaveBeenCalledWith('/pendientes');
    });

    it('un borrador solo también cuenta', async () => {
      expect((await ver('ADMIN', 0, true))!.textContent).toContain('1 borrador');
    });

    it('sin nada guardado no sale, y el técnico ya la tiene en su barra', async () => {
      expect(await ver('SUPERVISOR', 0)).toBeUndefined();
      TestBed.resetTestingModule();
      expect(await ver('TECNICO', 2)).toBeUndefined();
    });
  });
});
