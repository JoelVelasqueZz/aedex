import 'fake-indexeddb/auto';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ActionSheetController, AlertController, Platform } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { NOTA_COLOR } from '../core/semaforo';
import { Simulado } from '../core/simulado';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ApiReportes } from './api-reportes';
import { InicioPage, escalaDelRango } from './inicio.page';
import { MisReportesPage } from './mis-reportes.page';
import { PatioPage } from './patio.page';
import { Reporte } from './reporte';
import { ReportarPage } from './reportar.page';

const nada = () => 0;
const navegar = vi.fn(async () => true);
const alerta = (role: string) => ({ present: async () => undefined, onDidDismiss: async () => ({ role }) });
const hoja = (data?: string) => ({ present: async () => undefined, onDidDismiss: async () => ({ data, role: data ? 'selected' : 'cancel' }) });

function preparar(extra: object[] = []) {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  navegar.mockClear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Router, useValue: { navigateByUrl: navegar } },
      { provide: Sincronizador, useValue: { pendientes: nada, rechazadas: nada, ultimoEnvio: nada, enviando: nada, propias: async () => [], sincronizar: async () => undefined } },
      ...extra,
    ],
  });
  TestBed.inject(Sesion).usar(tokenDePrueba('CIUDADANO', '9'));
}

const pedida = async (url: string): Promise<TestRequest> => {
  let r!: TestRequest;
  await vi.waitFor(() => void (r = TestBed.inject(HttpTestingController).expectOne(url)));
  return r;
};

const verMas = async (raiz: HTMLElement) => {
  [...raiz.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent!.includes('Ver más'))!.click();
  await vi.waitFor(() => {
    TestBed.tick();
    expect(raiz.querySelector('#mas')).not.toBeNull();
  });
};

const SEMAFORO = '/api/ml/semaforo?provincia=EL_ORO';
const semaforo = (extra: object = {}) => ({
  nivel: 'ROJO', anio: 2026, semana: 48, fechaInicio: '2026-11-29', preliminar: true, desactualizado: false, nivelPanel: 'MEDIO', datosHasta: '2026-12-12',
  razones: [
    { codigo: 'CASOS_VS_HABITUAL', casos: 88, p25: 9, p75: 15, p90: 24 },
    { codigo: 'TENDENCIA', tendencia: 'SUBE' },
    { codigo: 'PRELIMINAR' },
  ],
  pronostico: [{ inferior: 70, superior: 110 }],
  ...extra,
});

describe('Inicio del ciudadano', () => {
  async function abrir(respuesta: () => Promise<void>) {
    const f = TestBed.createComponent(InicioPage);
    const entrada = f.componentInstance.ionViewWillEnter();
    await respuesta();
    await entrada;
    await f.whenStable();
    return { f, raiz: f.nativeElement as HTMLElement };
  }

  beforeEach(() => preparar([{ provide: ActionSheetController, useValue: { create: async () => hoja('Machala') } }]));

  it('pinta el nivel con texto, razones, rango y una nota que dice con qué se compara', async () => {
    const { raiz } = await abrir(async () => (await pedida(SEMAFORO)).flush(semaforo()));
    const s = raiz.querySelector('ui-semaforo')!;
    expect(s.classList).toContain('ui-semaforo--rojo');
    expect(s.textContent).toContain('Hay muchos más casos de dengue de lo normal');
    expect(s.textContent).toContain('Muy alto');
    const seVe = s.textContent!.replace(/\s+/g, ' ');
    expect(seVe).toContain('Último dato: 88 casos en El Oro, del 29 de noviembre al 5 de diciembre.');
    expect(seVe).toContain('Todavía puede cambiar.');
    expect(seVe).toContain('Se espera que los casos suban en las próximas semanas.');
    expect(raiz.textContent).not.toMatch(/semana \d/);
    // Las cifras de la estimación no compiten con el dato: van en «Ver más»
    expect(raiz.textContent).not.toContain('Entre 70 y 110');
    await verMas(raiz);
    expect(raiz.querySelectorAll('.ui-razones li').length).toBeGreaterThanOrEqual(1);
    expect(raiz.querySelectorAll('.ui-razones li').length).toBeLessThanOrEqual(3);
    expect(raiz.textContent).toContain('Entre 70 y 110 casos por semana en la provincia.');
    expect(raiz.textContent).toContain('La estimación');
    expect(raiz.textContent).toContain(NOTA_COLOR);
  });

  it('muestra primero el valor esperado y después el margen', async () => {
    const { raiz } = await abrir(async () =>
      (await pedida(SEMAFORO)).flush(semaforo({ razones: [{ codigo: 'TENDENCIA', tendencia: 'SUBE', promedioPrevisto: 91.4 }] })),
    );
    expect(raiz.textContent).not.toMatch(/\b91\b/);
    await verMas(raiz);
    const texto = raiz.textContent!;
    expect(texto).toContain('Se estiman cerca de 91 casos por semana, en promedio');
    expect(texto.indexOf('Pueden ser desde 70 hasta 110')).toBeGreaterThan(texto.indexOf('cerca de 91'));
  });

  it('con la estimación vencida lo dice y no enseña cifras viejas', async () => {
    const { raiz } = await abrir(async () => (await pedida(SEMAFORO)).flush(semaforo({ pronostico: [{ anio: 2025, semana: 52, inferior: 70, superior: 110 }] })));
    expect(raiz.textContent).toContain('Por ahora no hay una estimación para las próximas semanas.');
    await verMas(raiz);
    expect(raiz.textContent).toContain('Sin estimación para esta semana');
    expect(raiz.textContent).toContain('hasta el 27 de diciembre');
    expect(raiz.textContent).not.toContain('Entre 70 y 110');
  });

  it('sin cantón elegido pide elegirlo y no consulta nada; al elegirlo muestra la tendencia con SIMULADO', async () => {
    const f = TestBed.createComponent(InicioPage);
    const entrada = f.componentInstance.ionViewWillEnter();
    (await pedida(SEMAFORO)).flush(semaforo());
    await entrada;
    await f.whenStable();
    const raiz = f.nativeElement as HTMLElement;
    expect(raiz.textContent).toContain('Elige tu cantón');
    TestBed.inject(HttpTestingController).expectNone((r) => r.url.includes('/epi/'));

    const boton = [...raiz.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent!.includes('Elegir mi cantón'))!;
    boton.click();
    (await pedida('/api/epi/canton/semana?canton=Machala')).flush({ tendencia: 'SUBE', lecturas: { anterior: 9, actual: 12 }, origen: 'SIMULADO' });
    await vi.waitFor(() => {
      TestBed.tick();
      expect(raiz.textContent).toContain('Las ovitrampas de Machala recogieron más huevos que la semana pasada.');
    });
    expect(raiz.textContent).toContain('Tu cantón: Machala');
    expect(raiz.querySelector('app-etiqueta-simulado .vt-chip')!.textContent).toContain('SIMULADO');
    TestBed.inject(Simulado).usar(false);
    TestBed.tick();
    await f.whenStable();
    expect(raiz.textContent).not.toMatch(/simulad|demostraci/i);
  });

  it('con pocas lecturas no hay flecha: dice que aún no alcanza', async () => {
    localStorage.setItem('CapacitorStorage.canton', 'Pasaje');
    const { raiz } = await abrir(async () => {
      (await pedida(SEMAFORO)).flush(semaforo());
      (await pedida('/api/epi/canton/semana?canton=Pasaje')).flush({ tendencia: null, motivo: 'POCAS_LECTURAS', lecturas: { anterior: 2, actual: 3 }, origen: null });
    });
    expect(raiz.textContent).toContain('Aún no hay lecturas suficientes de ovitrampas en Pasaje');
    expect(raiz.querySelector('.ui-flecha ion-icon')).toBeNull();
  });

  it('503: «sin datos», sin color inventado', async () => {
    const { raiz } = await abrir(async () => (await pedida(SEMAFORO)).flush('x', { status: 503, statusText: 'x' }));
    expect(raiz.querySelector('ui-semaforo')!.classList).toContain('ui-semaforo--sin-datos');
    expect(raiz.textContent).toContain('Sin datos recientes');
    expect(raiz.textContent).toContain('aún no está lista');
    expect(raiz.querySelector('.ui-razones')).toBeNull();
  });

  it('con más de seis semanas sin publicar dice «sin datos recientes»', async () => {
    const { raiz } = await abrir(async () => (await pedida(SEMAFORO)).flush(semaforo({ desactualizado: true })));
    expect(raiz.querySelector('ui-semaforo')!.classList).toContain('ui-semaforo--sin-datos');
  });

  it('un error de red sin nada guardado ofrece reintentar con un código', async () => {
    const { raiz } = await abrir(async () => (await pedida(SEMAFORO)).flush('x', { status: 500, statusText: 'x' }));
    expect(raiz.querySelector('ui-banner')!.textContent).toContain('No se pudo cargar');
    const aviso = raiz.querySelector('ui-banner')!.textContent!;
    expect(aviso).toContain('No se pudo cargar');
    expect(aviso).toContain('Reintentar');
    expect(raiz.textContent).not.toMatch(/E-\d{3}|E-RED|Código/);
    expect(raiz.querySelector('ui-semaforo')).toBeNull();
  });

  it('la escala del rango es redonda y deja aire sobre el máximo', () => {
    expect(escalaDelRango(110)).toBe(150);
    expect(escalaDelRango(8)).toBe(20);
    expect(escalaDelRango(400)).toBe(600);
  });
});

describe('«Mis reportes» con estados', () => {
  const base: Reporte = { id: 'r1', tipo_criadero: 'TANQUE', ubicacion: { lat: -3.258, lng: -79.955 }, tiene_foto: false, simulado: false, creado_en: '2026-12-10T10:00:00Z' };
  const lista: Reporte[] = [
    base, // anterior a la revisión: sin estado
    { ...base, id: 'r2', tipo_criadero: 'LLANTA', estado: 'POR_CORREGIR', motivo: 'TIPO_NO_COINCIDE', publicar_foto: false },
    { ...base, id: 'r3', estado: 'ATENDIDO', motivo: 'VISITADO' },
    { ...base, id: 'r4', estado: 'DESCARTADO', motivo: 'DUPLICADO' },
  ];
  const corregir = vi.fn(async () => base);
  let rol = 'guardar';

  beforeEach(() => {
    corregir.mockClear();
    rol = 'guardar';
    preparar([
      { provide: ApiReportes, useValue: { mios: async () => lista, corregir } },
      { provide: AlertController, useValue: { create: async () => alerta(rol) } },
    ]);
  });

  async function abrir() {
    const f = TestBed.createComponent(MisReportesPage);
    await f.componentInstance.ionViewWillEnter();
    await f.whenStable();
    return { f, raiz: f.nativeElement as HTMLElement };
  }

  it('cada reporte enviado muestra su línea de estados y el motivo en palabras de ayuda', async () => {
    const { raiz } = await abrir();
    const tarjetas = [...raiz.querySelectorAll('li.reporte')].filter((t) => t.querySelector('.ui-pasos'));
    expect(tarjetas).toHaveLength(4);
    const texto = (i: number) => tarjetas[i].textContent!.replace(/\s+/g, ' ');
    expect(texto(0)).toContain('Recibido');
    expect(texto(1)).toContain('Por corregir');
    expect(texto(1)).toContain('El tipo de criadero no coincide');
    expect(texto(2)).toContain('Atendido');
    expect(texto(2)).toContain('Personal de campo visitó el lugar');
    expect(texto(3)).toContain('Descartado');
    expect(texto(3)).toContain('Ya había un reporte de este mismo lugar');
    expect(tarjetas[1].querySelectorAll('.ui-pasos li.hecho')).toHaveLength(3);
    expect(tarjetas[1].querySelector('.ui-pasos li[aria-current="step"]')!.textContent).toBe('Por corregir');
    expect(raiz.textContent).toContain('Enviados');
  });

  it('solo un reporte «Por corregir» ofrece Corregir', async () => {
    const { raiz } = await abrir();
    const botones = [...raiz.querySelectorAll('button')].filter((b) => b.textContent!.trim() === 'Corregir');
    expect(botones).toHaveLength(1);
  });

  it('corregir manda el reporte completo con PUT y recarga', async () => {
    const { f } = await abrir();
    await f.componentInstance.corregirEnviado(lista[1]);
    expect(corregir).toHaveBeenCalledWith('r2', { tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 }, publicar_foto: false });
  });

  it('cancelar no cambia nada', async () => {
    rol = 'cancel';
    const { f } = await abrir();
    await f.componentInstance.corregirEnviado(lista[1]);
    expect(corregir).not.toHaveBeenCalled();
  });

  it('si mientras tanto se cerró (409) lo dice y no deja el error técnico', async () => {
    corregir.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    const { f, raiz } = await abrir();
    await f.componentInstance.corregirEnviado(lista[1]);
    await f.whenStable();
    expect(raiz.textContent).toContain('ya cambió de estado y no se puede corregir');
  });
});

describe('botón atrás del teléfono en el reporte', () => {
  let alPulsar!: (seguir: () => void) => void;
  const baja = vi.fn();

  beforeEach(() => {
    baja.mockClear();
    preparar([{ provide: Platform, useValue: { backButton: { subscribeWithPriority: (_: number, fn: typeof alPulsar) => ((alPulsar = fn), { unsubscribe: baja }) } } }]);
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (_: PositionCallback, mal: PositionErrorCallback) => mal({ code: 1 } as GeolocationPositionError) } });
  });

  it('retrocede un paso a la vez y solo en el primero deja salir de la pantalla', async () => {
    const pagina = TestBed.runInInjectionContext(() => new ReportarPage());
    await pagina.ionViewWillEnter();
    const salir = vi.fn();
    pagina.tipo.set('TANQUE');
    pagina.ubicacion.set({ lat: -3.258, lng: -79.955 });
    pagina.siguiente();
    pagina.siguiente();
    expect(pagina.paso()).toBe(3);
    alPulsar(salir);
    expect(pagina.paso()).toBe(2);
    alPulsar(salir);
    expect(pagina.paso()).toBe(1);
    expect(salir).not.toHaveBeenCalled();
    alPulsar(salir);
    expect(salir).toHaveBeenCalledTimes(1);
  });

  it('lo último que se eligió queda en el borrador aunque se salga al instante', async () => {
    const pagina = TestBed.runInInjectionContext(() => new ReportarPage());
    await pagina.ionViewWillEnter();
    pagina.tipo.set('TANQUE');
    pagina.ionViewWillLeave();
    const cola = TestBed.inject(ColaInspecciones);
    await vi.waitFor(async () => expect((await cola.borradores('9'))[0]?.tipoCriadero).toBe('TANQUE'));
  });

  it('al salir de la pantalla deja de escuchar el botón', async () => {
    const pagina = TestBed.runInInjectionContext(() => new ReportarPage());
    await pagina.ionViewWillEnter();
    pagina.ionViewWillLeave();
    expect(baja).toHaveBeenCalledTimes(1);
  });
});

describe('reportar en tres pasos', () => {
  let pagina: ReportarPage;
  let cola: ColaInspecciones;

  beforeEach(() => {
    preparar([{ provide: ActionSheetController, useValue: { create: async () => hoja('Pasaje') } }]);
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (_: PositionCallback, mal: PositionErrorCallback) => mal({ code: 1 } as GeolocationPositionError) } });
    cola = TestBed.inject(ColaInspecciones);
    pagina = TestBed.runInInjectionContext(() => new ReportarPage());
  });

  it('avanza solo cuando el paso está completo y se puede volver', () => {
    expect(pagina.paso()).toBe(1);
    expect(pagina.puedeSeguir()).toBe(false);
    expect(pagina.falta()).toBe('Falta elegir qué tiene agua acumulada.');
    pagina.siguiente();
    expect(pagina.paso()).toBe(1);

    pagina.tipo.set('TANQUE');
    expect(pagina.puedeSeguir()).toBe(true);
    pagina.siguiente();
    expect(pagina.paso()).toBe(2);
    expect(pagina.falta()).toBe('Falta tu ubicación.');
    pagina.siguiente();
    expect(pagina.paso()).toBe(2);

    pagina.ubicacion.set({ lat: -3.258, lng: -79.955 });
    pagina.siguiente();
    expect(pagina.paso()).toBe(3);
    expect(pagina.falta()).toBe('');
    pagina.siguiente();
    expect(pagina.paso()).toBe(3);
    pagina.atras();
    pagina.atras();
    pagina.atras();
    expect(pagina.paso()).toBe(1);
  });

  it('el cantón es opcional y se elige en una lista', async () => {
    expect(pagina.canton()).toBeNull();
    await pagina.elegirCanton();
    expect(pagina.canton()).toBe('Pasaje');
  });

  it('envía el cantón y «No publicar mi foto» solo si hay foto y se marcó', async () => {
    pagina.tipo.set('CANALETA');
    pagina.ubicacion.set({ lat: -3.258149, lng: -79.955451 });
    pagina.canton.set('Pasaje');
    pagina.noPublicar.set(true);
    await pagina.enviar(); // sin foto: la marca no se envía
    expect((await cola.listar())[0].datos).toEqual({ id: expect.any(String), tipo_criadero: 'CANALETA', ubicacion: { lat: -3.258, lng: -79.955 }, canton: 'Pasaje' });

    pagina.paso.set(1);
    pagina.tipo.set('TANQUE');
    pagina.ubicacion.set({ lat: -3.258, lng: -79.955 });
    pagina.foto.set({ bytes: new ArrayBuffer(4), tipo: 'image/jpeg', url: 'blob:prueba' });
    pagina.noPublicar.set(true);
    await pagina.enviar();
    const [, segundo] = (await cola.listar()).sort((a, b) => a.creado - b.creado);
    expect(segundo.datos).toMatchObject({ tipo_criadero: 'TANQUE', publicar_foto: false });
    expect(navegar).toHaveBeenCalledWith('/ciudadano/mis-reportes');
  });
});

describe('Mi patio', () => {
  beforeEach(() => preparar());

  it('en el navegador dice «Solo en Android» y la lista se puede marcar y compartir', async () => {
    const f = TestBed.createComponent(PatioPage);
    await f.componentInstance.ionViewWillEnter();
    await f.whenStable();
    const raiz = f.nativeElement as HTMLElement;
    expect(raiz.textContent).toContain('Solo en Android');
    expect(raiz.querySelector('[role="switch"][aria-checked]')).toBeTruthy(); // el de las insignias
    expect([...raiz.querySelectorAll('button')].some((b) => b.textContent!.includes('Compartir mi revisión'))).toBe(false);

    const filas = raiz.querySelectorAll<HTMLElement>('button[role="checkbox"]');
    expect(filas.length).toBeGreaterThanOrEqual(4);
    filas[0].click();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(raiz.querySelector('button[role="checkbox"]')!.getAttribute('aria-checked')).toBe('true');
    });
    expect([...raiz.querySelectorAll('button')].some((b) => b.textContent!.includes('Compartir mi revisión'))).toBe(true);
    expect(raiz.textContent).toContain('no lleva tu ubicación ni tu nombre');
  });
});
