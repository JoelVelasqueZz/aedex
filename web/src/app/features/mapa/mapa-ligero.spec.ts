import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Canton } from '../../core/canton';
import { Preferencias } from '../../core/preferencias';
import { CARGAR_ESCENA } from '../../relieve/relieve';
import { DENSIDAD, EJEMPLO } from './ejemplo';
import { Mapa } from './mapa';

const API = 'http://127.0.0.1:8080/api';
const cuadro = (o: number, s: number) => [[[[o, s], [o + 0.2, s], [o + 0.2, s + 0.2], [o, s + 0.2], [o, s]]]];
/** Machala y Chilla como dos cuadros: basta para saber qué se pinta y dónde se toca. */
const TERRITORIO = {
  relieve: { oeste: -80.4, este: -79.3, sur: -4, norte: -3, ancho: 2, alto: 2, pasoM: 1, maximoM: 1 },
  atribucion: { relieve: '', cantones: '' },
  cantones: [{ id: 'machala', nombre: 'Machala', poligonos: cuadro(-80.05, -3.35) }, { id: 'chilla', nombre: 'Chilla', poligonos: cuadro(-79.7, -3.55) }],
};

describe('Mapa en modo ligero', () => {
  let vista: ComponentFixture<Mapa>;
  let api: HttpTestingController;
  let cargar: ReturnType<typeof vi.fn>;
  const el = () => vista.nativeElement as HTMLElement;
  const todos = (s: string) => [...el().querySelectorAll<HTMLElement>(s)];
  const boton = (t: string) => todos('button').find((b) => b.textContent!.includes(t));
  const asentar = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await vista.whenStable();
    }
  };
  const crear = async (graficos: 'auto' | 'ligero') => {
    localStorage.setItem('vt-panel-preferencias', JSON.stringify({ graficos }));
    cargar = vi.fn(() => new Promise<never>(() => {}));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: CARGAR_ESCENA, useValue: cargar }] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Mapa);
    await asentar();
    api.match((r) => r.url.includes('/geolab/geojson')).forEach((p) => p.flush(EJEMPLO));
    api.match((r) => r.url.includes('/geolab/barrios/densidad')).forEach((p) => p.flush({ simulado: true, aviso: 'x', datos: DENSIDAD }));
    api.match((r) => r.url.includes('umbrales')).forEach((p) => p.flush({ media: 20, alta: 50, critica: 100 }));
    await asentar();
    api.match((r) => r.url === `${API}/objetos` || r.url.startsWith(`${API}/objetos`)).forEach((p) => p.flush([{ id: 'u-1', nombre: 'ovi-01', tipo: 'OVITRAMPA', estado: 'ACTIVO' }]));
    api.match((r) => r.url === `${API}/zonas`).forEach((p) => p.flush([]));
    api.match((r) => r.url === `${API}/inspecciones`).forEach((p) =>
      p.flush([{ objeto_id: 'u-1', timestamp: '2026-11-24T13:00:00.000Z', formulario: { huevos: 78 } }], { headers: { 'X-Total-Count': '1' } }));
    await asentar();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-25T15:00:00Z') });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1300);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ getExtension: () => null } as never);
    // Las alturas solo las usa la escena, que aquí no se dibuja
    vi.stubGlobal('fetch', vi.fn((url: string) => (url.includes('cantones') ? Promise.resolve(new Response(JSON.stringify(TERRITORIO))) : new Promise(() => {}))));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('abre en plano, no descarga el 3D y trae los mismos cantones, colores y nombres', async () => {
    await crear('ligero');
    expect(el().querySelector('app-relieve')).toBeNull();
    expect(cargar).not.toHaveBeenCalled();
    expect(todos('.territorio .canton').map((p) => p.dataset['id']).sort()).toEqual(['chilla', 'machala']);
    expect(el().querySelector('.territorio [data-id=machala]')!.classList.contains('zona-0')).toBe(true);
    // Los vecinos llevan tonos distintos; el dato va en el punto junto al nombre
    expect(el().querySelector('.territorio .canton[data-id=chilla]')!.classList.contains('zona-1')).toBe(true);
    const punto = (id: string) => el().querySelector<HTMLElement>(`app-rotulos-cantones [data-id=${id}] .nivel`)!.getAttribute('style');
    expect(punto('machala')).toContain('--tono-3');
    expect(punto('chilla')).toContain('--trama');
    // Sin lecturas lleva la trama de «sin datos», no el color de ninguna
    expect(el().querySelector('.territorio .trama[data-id=chilla]')!.classList.contains('sin-datos')).toBe(true);
    const nombre = (id: string) => el().querySelector(`app-rotulos-cantones [data-id=${id}]`)!.getAttribute('aria-label');
    expect(nombre('machala')).toContain('Empieza aquí. Machala');
    expect(nombre('chilla')).toBe('Chilla: Sin datos');
    expect(el().querySelector('.leyenda')!.textContent).toContain('Ovitrampas leídas con huevos');
    expect(el().querySelector('app-prioridades .fila')).toBeTruthy();
    // Es la primera del archivo y carga todo el mapa: con el equipo ocupado pasa de los 5 s habituales
  }, 20_000);

  it('un toque sobre un cantón, o en su nombre, entra en él', async () => {
    await crear('ligero');
    const mapa = (vista.componentInstance as any).dibujo().mapa;
    mapa.fire('click', { latlng: { lat: -3.25, lng: -79.95 } });
    await asentar();
    expect(TestBed.inject(Canton).actual().id).toBe('machala');
    expect(todos('.territorio')).toHaveLength(0);
    TestBed.inject(Canton).elegir('el-oro');
    await asentar();
    el().querySelector<HTMLElement>('app-rotulos-cantones [data-id=chilla]')!.click();
    await asentar();
    expect(TestBed.inject(Canton).actual().id).toBe('chilla');
  });

  it('«Ver en 3D» sirve para esta visita y no cambia lo guardado', async () => {
    await crear('ligero');
    boton('Ver en 3D')!.click();
    await asentar();
    expect(el().querySelector('app-relieve canvas')).toBeTruthy();
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(Preferencias).valor().graficos).toBe('ligero');
    boton('Ver en plano')!.click();
    await asentar();
    expect(todos('.territorio .canton')).toHaveLength(2);
  });

  it('en automático abre en 3D como siempre', async () => {
    await crear('auto');
    expect(el().querySelector('app-relieve canvas')).toBeTruthy();
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(boton('Ver en plano')).toBeTruthy();
  });
});
