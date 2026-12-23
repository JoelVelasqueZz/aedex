import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { Sincronizador } from '../cola/sincronizador';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ApiReportes } from './api-reportes';
import { MisReportesPage } from './mis-reportes.page';
import { PrevencionPage } from './prevencion.page';
import { ReportarPage } from './reportar.page';

describe('pantallas del ciudadano', () => {
  const navegar = vi.fn(async () => true);
  const nada = () => 0;

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    navegar.mockClear();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_: PositionCallback, mal: PositionErrorCallback) => mal({ code: 1 } as GeolocationPositionError),
      },
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigateByUrl: navegar } },
        { provide: AlertController, useValue: {} },
        { provide: ApiReportes, useValue: { mios: async () => [] } },
        {
          provide: Sincronizador,
          useValue: { pendientes: nada, rechazadas: nada, ultimoEnvio: nada, enviando: nada, propias: async () => [] },
        },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba('CIUDADANO', '9'));
  });

  it('«Enviar reporte» espera al tipo y a la ubicación, y dice qué falta', async () => {
    const f = TestBed.createComponent(ReportarPage);
    f.componentInstance.paso.set(3); // el envío vive en el último de los tres pasos
    const raiz: HTMLElement = f.nativeElement;
    const boton = () => raiz.querySelector<HTMLElement & { disabled: boolean }>('ion-footer button')!;
    const falta = () => raiz.querySelector('ion-footer .falta')?.textContent?.trim();
    const ver = async (tipo: boolean, ubicacion: boolean) => {
      f.componentInstance.tipo.set(tipo ? 'TANQUE' : undefined);
      f.componentInstance.ubicacion.set(ubicacion ? { lat: -3.258, lng: -79.955 } : undefined);
      await f.whenStable();
      return [boton().disabled, falta()];
    };

    expect(await ver(false, false)).toEqual([true, 'Falta elegir qué tiene agua acumulada y tu ubicación.']);
    expect(await ver(true, false)).toEqual([true, 'Falta tu ubicación.']);
    expect(await ver(false, true)).toEqual([true, 'Falta elegir qué tiene agua acumulada.']);
    expect(await ver(true, true)).toEqual([false, undefined]);
  });

  it('la ubicación denegada se avisa en tono neutro, sin ámbar de advertencia', async () => {
    const f = TestBed.createComponent(ReportarPage);
    f.componentInstance.paso.set(2); // la ubicación se muestra en el segundo de los tres pasos
    const raiz: HTMLElement = f.nativeElement;
    await f.componentInstance.ubicar();
    await f.whenStable();

    // Va en su lugar, junto a la ubicación, y no como un aviso de error
    const motivo = raiz.querySelector('.ubicacion .motivo')!;
    expect(motivo.textContent).toContain('el permiso está denegado');
    expect(raiz.querySelector('.ubicacion .medida')!.textContent).toContain('Sin ubicación');
    expect(raiz.querySelector('.ubicacion .medida')!.classList).not.toContain('bien');
    expect(raiz.querySelector('app-aviso, [role=alert], .ui-banner--error, .ui-banner--alerta, .vt-chip--medio')).toBeNull();
  });

  it('«Mis reportes» vacío invita a hacer el primero', async () => {
    const f = TestBed.createComponent(MisReportesPage);
    const raiz: HTMLElement = f.nativeElement;
    await f.componentInstance.ionViewWillEnter();
    await f.whenStable();

    const vacio = raiz.querySelector('.ui-vacio')!;
    expect(vacio.querySelector('svg')).toBeTruthy();
    const boton = vacio.querySelector<HTMLElement>('button')!;
    expect(boton.textContent?.trim()).toBe('Hacer mi primer reporte');
    boton.click();
    expect(navegar).toHaveBeenCalledWith('/ciudadano/reportar');
  });

  it('Prevención muestra la situación en una tarjeta corta y, sin red, solo los consejos', async () => {
    const f = TestBed.createComponent(PrevencionPage);
    const raiz: HTMLElement = f.nativeElement;
    const api = TestBed.inject(HttpTestingController);

    const sinRed = f.componentInstance.ionViewWillEnter();
    api.expectOne('/api/datos/situacion/ciudadano').error(new ProgressEvent('error'));
    await sinRed;
    await f.whenStable();
    expect(raiz.querySelector('.situacion')).toBeNull();

    const conRed = f.componentInstance.ionViewWillEnter();
    api.expectOne('/api/datos/situacion/ciudadano').flush({ tendencia: 'ESTABLE', mensaje: 'Los casos se mantienen.', fechaCorte: '2026-11-07', preliminar: true });
    await conRed;
    await f.whenStable();
    expect(raiz.querySelector('.situacion')!.textContent).toContain('Los casos se mantienen.');
    expect(raiz.querySelector('.situacion')!.textContent).toContain('preliminares del Ministerio de Salud hasta el 07/11/2026');
  });
});
