import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { RutaPage } from '../ruta/ruta.page';
import { tokenDePrueba } from '../testing/testing';
import { DatosSync, estadoFranja, estadoSync } from './estado-sync';
import { Sincronizador } from './sincronizador';

const base: DatosSync = {
  conectado: true, esperaWifi: false, enviando: false, pendientes: 0, rechazadas: 0, fallo: null, ultimoEnvio: null, ahora: 1_000_000,
};

describe('un solo aviso de envío, y rojo solo si hay que hacer algo', () => {
  it('lo que la app reintenta sola no alarma', () => {
    expect(estadoSync({ ...base, pendientes: 2, fallo: 'envio' })?.tipo).toBe('neutro');
    expect(estadoSync({ ...base, ciudadano: true, pendientes: 1, fallo: 'limite' })?.tipo).toBe('neutro');
  });

  it('una rechazada manda sobre un reintento: es lo único que pide algo a la persona', () => {
    const d: DatosSync = { ...base, pendientes: 1, rechazadas: 1, fallo: 'envio' };
    expect(estadoSync(d)).toMatchObject({ tipo: 'error', accion: 'Corregir' });
    expect(estadoFranja(d, true)).toMatchObject({ tipo: 'error', accion: 'Corregir' });
  });

  it('sin señal, «Hoy» no repite lo que ya dice la franja de la barra inferior', async () => {
    localStorage.clear();
    // También el navegador está sin conexión: la comprobación del arranque llega más tarde y no debe pisar esta
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const ruta = [{ objeto_id: 'a1', nombre: 'OV-0001', tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z', ubicacion: { type: 'Point', coordinates: [-79.96, -3.26] } }];
    await Preferences.set({ key: 'ruta', value: JSON.stringify(ruta) });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        {
          provide: Sincronizador,
          useValue: {
            pendientes: signal(3), rechazadas: signal(0), enviando: signal(false), ultimoEnvio: signal(null), fallo: signal(null),
            contar: async () => undefined, propias: async () => [],
          },
        },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba());
    const red = TestBed.inject(Red);
    red.leerRed = async () => ({ connected: false, connectionType: 'none' });
    await red.comprobar();
    expect(red.conectado()).toBe(false);
    const f = TestBed.createComponent(RutaPage);
    const entrar = f.componentInstance.ionViewWillEnter();
    const api = TestBed.inject(HttpTestingController);
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r));
      for (const p of api.match(() => true)) p.error(new ProgressEvent('error'));
    }
    await entrar;
    await f.whenStable();
    const texto = (f.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(texto).toContain('OV-0001');
    expect(texto).not.toMatch(/sin conexión|sin señal|en cola|por enviar|no se pudo actualizar/i);
    expect(red.conectado()).toBe(false);
    vi.restoreAllMocks();
  });
});
