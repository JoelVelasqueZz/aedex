import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { Bloqueo } from '../componentes/bloqueo';
import { ConfigMovilServicio } from './config-movil';
import { VersionWeb, conFormulario } from './version-web';

function sw() {
  return {
    isEnabled: true,
    versionUpdates: new Subject<{ type: string }>(),
    unrecoverable: new Subject<unknown>(),
    checkForUpdate: vi.fn(async () => true),
    activateUpdate: vi.fn(async () => true),
  };
}

describe('versión de la app en el navegador', () => {
  it('sin service worker (APK) no está activa', () => {
    expect(TestBed.inject(VersionWeb).activa).toBe(false);
  });

  it('avisa cuando hay una versión descargada, pero no recarga sola', () => {
    const falso = sw();
    TestBed.configureTestingModule({ providers: [{ provide: SwUpdate, useValue: falso }] });
    const version = TestBed.inject(VersionWeb);
    version.recargar = vi.fn();
    falso.versionUpdates.next({ type: 'VERSION_DETECTED' });
    expect(version.hayNueva()).toBe(false);
    falso.versionUpdates.next({ type: 'VERSION_READY' });
    expect(version.hayNueva()).toBe(true);
    expect(version.recargar).not.toHaveBeenCalled();
  });

  it('al tocar «Actualizar» la activa y recarga; si lo guardado se perdió, recarga sola', async () => {
    const falso = sw();
    TestBed.configureTestingModule({ providers: [{ provide: SwUpdate, useValue: falso }] });
    const version = TestBed.inject(VersionWeb);
    version.recargar = vi.fn();
    await version.aplicar();
    expect(falso.activateUpdate).toHaveBeenCalled();
    falso.unrecoverable.next({});
    expect(version.recargar).toHaveBeenCalledTimes(2);
  });

  it('no se ofrece actualizar donde recargar perdería lo que se está escribiendo', () => {
    for (const url of ['/login', '/registro', '/inspeccion/abc?canal=QR', '/instalacion/abc', '/revision/9', '/ciudadano/reportar', '/ciudadano/mis-reportes/9/editar', '/ciudadano/mis-reportes/pendiente/9']) {
      expect(conFormulario(url), url).toBe(true);
    }
    for (const url of ['/', '/ruta', '/revision', '/pendientes', '/ajustes', '/ciudadano/inicio', '/ciudadano/mis-reportes', '/ciudadano/mis-reportes/9']) {
      expect(conFormulario(url), url).toBe(false);
    }
  });

  it('en el navegador, «hace falta actualizar» no pide instalar nada', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: SwUpdate, useValue: sw() },
        {
          provide: ConfigMovilServicio,
          useValue: {
            version: '1.0.0',
            config: () => ({ versionMinima: '2.0.0' }),
            actualizacionRequerida: () => true,
            mantenimiento: () => ({ activo: false, mensaje: '', hasta: '' }),
            refrescar: async () => undefined,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Bloqueo);
    fixture.detectChanges();
    const texto = (fixture.nativeElement as HTMLElement).textContent!;
    expect(texto).toContain('Actualizar');
    expect(texto).not.toContain('Instala la versión nueva');
  });
});
