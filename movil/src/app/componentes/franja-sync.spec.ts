import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContenidoCola, Sincronizador } from '../cola/sincronizador';
import { Frescura } from '../core/frescura';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { FranjaSync, muestraDatosGuardados } from './franja-sync';
import { TurnoAvisos } from './turno-avisos';

describe('muestraDatosGuardados', () => {
  it('Inicio, Hoy y la supervisión muestran datos guardados', () => {
    for (const r of ['/ciudadano/inicio', '/ruta', '/revision', '/metricas', '/ruta?x=1', '/revision/abc']) expect(muestraDatosGuardados(r)).toBe(true);
  });

  it('Reportar y los formularios no: ahí no hay datos guardados que mostrar', () => {
    for (const r of ['/ciudadano/reportar', '/ciudadano/mis-reportes', '/pendientes', '/escanear', '/inspeccion/abc', '/rutaextra']) expect(muestraDatosGuardados(r)).toBe(false);
  });
});

describe('el aviso no repite lo que la pantalla ya tiene arriba', () => {
  it('lo rechazado sale en Inicio y no en Mis reportes; la falta de conexión, en las dos', () => {
    const ruta = signal('/ciudadano/inicio');
    const conectado = signal(true);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: TurnoAvisos, useValue: { ruta } },
        { provide: Red, useValue: { conectado, enEsperaDeWifi: signal(false) } },
        { provide: Sesion, useValue: { usuario: signal({ rol: 'CIUDADANO' }) } },
        { provide: Frescura, useValue: { fecha: signal(null) } },
        { provide: ContenidoCola, useValue: { conInstalaciones: signal(false) } },
        { provide: Sincronizador, useValue: { enviando: signal(false), pendientes: signal(0), rechazadas: signal(1), fallo: signal('rechazo') } },
      ],
    });
    const franja = TestBed.runInInjectionContext(() => new FranjaSync());
    expect(franja.visible()?.accion).toBe('Corregir');
    ruta.set('/ciudadano/mis-reportes');
    expect(franja.visible()).toBeNull();
    conectado.set(false);
    expect(franja.visible()?.texto).toContain('Sin conexión');
  });
});
