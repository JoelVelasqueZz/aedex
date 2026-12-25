import 'fake-indexeddb/auto';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { errorCuenta } from '../core/cuenta';
import { CARGAR_GOOGLE } from '../core/google';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { AjustesPage } from './ajustes.page';
import { EliminarConGoogle } from './eliminar-con-google';

const ME = '/api/auth/me';
const REPORTES = '/api/inspecciones/reportes/mios';
const ok = { status: 204, statusText: 'No Content' };

describe('eliminar una cuenta sin contraseña', () => {
  let http: HttpTestingController;
  const alerta = vi.fn();
  const irA = vi.fn(async () => true);
  const gis = { initialize: vi.fn(), renderButton: vi.fn() };
  const atender = async (url: string, metodo: string, cuerpo: object | null, opciones = {}) => {
    let r!: ReturnType<HttpTestingController['expectOne']>;
    await vi.waitFor(() => void (r = http.expectOne((q) => q.url === url && q.method === metodo)));
    r.flush(cuerpo, opciones);
    return r.request.body;
  };

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    [alerta, irA, gis.initialize].forEach((m) => m.mockClear());
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: Router, useValue: { navigateByUrl: irA } },
        { provide: AlertController, useValue: { create: alerta } },
        { provide: CARGAR_GOOGLE, useValue: async () => gis },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(Sesion).usar(tokenDePrueba('CIUDADANO', '9'));
  });

  const abrir = async (tienePassword: boolean) => {
    const f = TestBed.createComponent(AjustesPage);
    f.detectChanges();
    const hecho = f.componentInstance.eliminarCuenta().catch(() => undefined);
    await atender(ME, 'GET', { nombre: 'Ana', tienePassword, tieneGoogle: true });
    return { f, hecho };
  };

  it('no ofrece cambiar la contraseña y confirma con Google en vez de pedirla', async () => {
    const { f, hecho } = await abrir(false);
    await hecho;
    f.detectChanges();
    expect(alerta).not.toHaveBeenCalled();
    expect(f.componentInstance.borrarConGoogle()).toBe(true);
    const filas = [...(f.nativeElement as HTMLElement).querySelectorAll('ui-fila')].map((x) => x.textContent);
    expect(filas.some((t) => t!.includes('Cambiar contraseña'))).toBe(false);
    expect(filas.some((t) => t!.includes('Eliminar mi cuenta'))).toBe(true);
  });

  it('quien unió Google pero tiene contraseña sigue confirmando con ella', async () => {
    alerta.mockResolvedValue({ present: async () => undefined, onDidDismiss: async () => ({ role: 'cancel' }) });
    const { f, hecho } = await abrir(true);
    await hecho;
    expect(alerta).toHaveBeenCalledTimes(1);
    expect(f.componentInstance.borrarConGoogle()).toBe(false);
  });

  it('con el token de Google comprueba, borra los reportes, después la cuenta, y cierra la sesión', async () => {
    const { f, hecho } = await abrir(false);
    await hecho;
    const borrado = f.componentInstance.eliminarConGoogle('g-token');
    expect(await atender(`${ME}/verificar`, 'POST', null, ok)).toEqual({ googleToken: 'g-token' });
    await atender(REPORTES, 'DELETE', null, ok);
    expect(await atender(ME, 'DELETE', null, ok)).toEqual({ googleToken: 'g-token' });
    await borrado;
    expect(TestBed.inject(Sesion).usuario()).toBeNull();
    expect(irA).toHaveBeenCalledWith('/login', { replaceUrl: true });
  });

  it('con otra cuenta de Google no se borra nada y se dice cuál es el problema', async () => {
    const { f, hecho } = await abrir(false);
    await hecho;
    const borrado = f.componentInstance.eliminarConGoogle('de-otra-persona');
    await atender(`${ME}/verificar`, 'POST', { codigo: 'OTRA_CUENTA_GOOGLE' }, { status: 403, statusText: 'x' });
    await borrado;
    http.expectNone(REPORTES);
    expect(TestBed.inject(Sesion).usuario()).not.toBeNull();
    expect(f.componentInstance.aviso()!.texto).toContain('Esa no es la cuenta de Google con la que entras');
    expect(errorCuenta(new HttpErrorResponse({ status: 403, error: { codigo: 'GOOGLE_NO_VALIDO' } }))).toContain('No se pudo confirmar con Google');
  });

  it('la hoja avisa de que elegir la cuenta borra todo, y no entrega nada hasta elegirla', async () => {
    const f = TestBed.createComponent(EliminarConGoogle);
    const elegida = vi.fn();
    f.componentInstance.elegida.subscribe(elegida);
    f.detectChanges();
    await atender('/api/auth/google/inicio', 'POST', { activo: true, clientId: 'c', nonce: 'n' });
    await vi.waitFor(() => expect(gis.initialize).toHaveBeenCalled());
    expect((f.nativeElement as HTMLElement).textContent).toContain('al elegirla se borra todo');
    expect(elegida).not.toHaveBeenCalled();
    gis.initialize.mock.calls[0][0].callback({ credential: 'g' });
    expect(elegida).toHaveBeenCalledWith('g');
  });
});
