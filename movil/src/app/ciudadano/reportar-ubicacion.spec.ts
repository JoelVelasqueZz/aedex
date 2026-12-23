import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ActionSheetController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ReportarPage } from './reportar.page';
import { CENTROS_CANTON, UltimaUbicacion } from './ubicacion-aproximada';

describe('reportar sin GPS (sin conexión)', () => {
  const navegar = vi.fn(async () => true);
  const nada = () => 0;
  let hoja: { create: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    navegar.mockClear();
    // El GPS no responde nunca: como en modo avión
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: () => undefined } });
    hoja = { create: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigateByUrl: navegar } },
        { provide: ActionSheetController, useValue: hoja },
        { provide: Sincronizador, useValue: { pendientes: nada, rechazadas: nada, ultimoEnvio: nada, enviando: nada, propias: async () => [], sincronizar: async () => undefined } },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba('CIUDADANO', '9'));
  });
  afterEach(() => vi.useRealTimers());

  it('tras unos 12 s sin ubicación ofrece alternativas, sin bloquear «Reintentar»', async () => {
    vi.useFakeTimers();
    const f = TestBed.createComponent(ReportarPage);
    f.componentInstance.paso.set(2);
    void f.componentInstance.ubicar();
    expect(f.componentInstance.sinGps()).toBe(false);
    await vi.advanceTimersByTimeAsync(12_500);
    expect(f.componentInstance.sinGps()).toBe(true);
    expect(f.componentInstance.buscando()).toBe(true); // sigue esperando al GPS…
    void f.componentInstance.ubicar(); // …y reintentar no está bloqueado
    expect(f.componentInstance.sinGps()).toBe(false);
  });

  it('con el permiso bloqueado sale el bloque común, y se puede seguir con una aproximada', async () => {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (_: unknown, mal: PositionErrorCallback) => mal({ code: 1, message: 'User denied Geolocation' } as GeolocationPositionError) } });
    const f = TestBed.createComponent(ReportarPage);
    f.componentInstance.paso.set(2);
    await f.componentInstance.ubicar();
    await f.whenStable();
    const html = f.nativeElement as HTMLElement;
    const bloque = html.querySelector('app-permiso-denegado')!;
    expect(bloque.textContent).toContain('La ubicación está bloqueada');
    expect([...bloque.querySelectorAll('button')].map((b) => b.textContent!.trim())).toEqual(['Reintentar']);
    expect(html.textContent).toContain('Usar el centro de mi cantón');
    expect(html.textContent).not.toContain('No se pudo obtener la ubicación');
  });

  it('la última ubicación conocida deja continuar, marcada como aproximada', async () => {
    await TestBed.inject(UltimaUbicacion).guardar({ lat: -3.2581234, lng: -79.9554321 });
    const f = TestBed.createComponent(ReportarPage);
    f.componentInstance.ultima.set(await TestBed.inject(UltimaUbicacion).leer());
    f.componentInstance.usarUltima();
    expect(f.componentInstance.ubicacion()).toEqual({ lat: -3.258, lng: -79.955 });
    expect(f.componentInstance.origen()).toBe('ULTIMA');
    expect(f.componentInstance.puedeSeguir()).toBe(false); // falta el tipo, no la ubicación
    f.componentInstance.paso.set(2);
    expect(f.componentInstance.puedeSeguir()).toBe(true);
  });

  it('elegir el cantón pone el centro del cantón y lo guarda en la cola como aproximado, sin conexión', async () => {
    hoja.create.mockResolvedValue({ present: async () => undefined, onDidDismiss: async () => ({ data: 'Machala', role: 'selected' }) });
    const f = TestBed.createComponent(ReportarPage);
    const p = f.componentInstance;
    await p.usarCanton();
    expect(p.canton()).toBe('Machala');
    expect(p.ubicacion()).toEqual(CENTROS_CANTON.Machala);
    expect(p.origen()).toBe('CANTON');

    p.tipo.set('TANQUE');
    p.paso.set(3);
    await p.enviar();
    const [en] = await TestBed.inject(ColaInspecciones).listar();
    expect(en.ubicacionAproximada).toBe('CANTON');
    expect(en.datos).toMatchObject({ canton: 'Machala', ubicacion_aproximada: true }); // el servidor guarda la marca
    expect(navegar).toHaveBeenCalledWith('/ciudadano/mis-reportes');
  });

  it('con GPS no queda marcado como aproximado', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: -3.2581, longitude: -79.9554, accuracy: 10 } } as GeolocationPosition) },
    });
    const f = TestBed.createComponent(ReportarPage);
    await f.componentInstance.ubicar();
    expect(f.componentInstance.origen()).toBe('GPS');
    f.componentInstance.tipo.set('LLANTA');
    f.componentInstance.paso.set(3);
    await f.componentInstance.enviar();
    const [en] = await TestBed.inject(ColaInspecciones).listar();
    expect(en.ubicacionAproximada).toBeUndefined();
    expect('ubicacion_aproximada' in en.datos).toBe(false); // con GPS no se manda el campo
  });
});
