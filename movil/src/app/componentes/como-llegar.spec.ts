import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { ActionSheetController, AlertController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { Sincronizador } from '../cola/sincronizador';
import { ComoLlegar, urlGeo, urlRuta } from '../core/como-llegar';
import { Demo } from '../core/demo/demo';
import { Sesion } from '../core/sesion';
import { Trampa, Trampas } from '../core/trampas';
import { InspeccionPage } from '../inspeccion/inspeccion.page';
import { ApiRevision } from '../revision/api-revision';
import { Bandeja } from '../revision/bandeja';
import { DetalleRevisionPage } from '../revision/detalle.page';
import { ReporteRevision } from '../revision/revision';
import { tokenDePrueba } from '../testing/testing';
import { ComoLlegarBloque } from './como-llegar';

const punto = { lat: -3.258, lng: -79.955 };
const create = vi.fn();
const abrirUrl = vi.fn();
let respuesta = 'confirm';

const alertas = { provide: AlertController, useValue: { create } };

/** Deja listos el diálogo y la apertura del mapa de mentira: nada se abre de verdad. */
function preparar(extra: object[] = [], nativo = false) {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  respuesta = 'confirm';
  create.mockReset();
  // Lo que se contesta es lo que valía `respuesta` al abrirse el diálogo
  create.mockImplementation(async () => {
    const role = respuesta;
    return { present: async () => undefined, onDidDismiss: async () => ({ role }) };
  });
  abrirUrl.mockReset();
  TestBed.configureTestingModule({ providers: [alertas, ...extra] });
  const como = TestBed.inject(ComoLlegar);
  como.nativo = nativo;
  como.abrirUrl = abrirUrl;
}

const texto = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();

describe('bloque «Cómo llegar»', () => {
  async function montar(entradas: Record<string, unknown>, nativo = false) {
    preparar([], nativo);
    const f = TestBed.createComponent(ComoLlegarBloque);
    for (const [clave, valor] of Object.entries(entradas)) f.componentRef.setInput(clave, valor);
    await f.whenStable();
    return { f, raiz: f.nativeElement as HTMLElement };
  }
  const boton = (raiz: HTMLElement) => raiz.querySelector<HTMLButtonElement>('button.ui-boton--principal')!;

  it('el botón grande es la acción y las coordenadas quedan como texto secundario', async () => {
    const { raiz } = await montar({ destino: punto, decimales: 3, rotulo: 'Ubicación aproximada (unos 100 m)' });
    expect(texto(boton(raiz))).toBe('Cómo llegar');
    const coordenadas = raiz.querySelector('p.ui-suave')!;
    expect(texto(coordenadas)).toBe('Ubicación aproximada (unos 100 m): -3.258, -79.955');
    // primero la acción, después el texto
    expect(boton(raiz).compareDocumentPosition(coordenadas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sin destino o con un destino roto no dibuja nada', async () => {
    for (const destino of [undefined, null, { lat: NaN, lng: -79.9 }, { lat: 120, lng: 0 }]) {
      const { raiz } = await montar({ destino });
      expect(raiz.querySelector('button'), JSON.stringify(destino)).toBeNull();
      expect(texto(raiz)).toBe('');
      TestBed.resetTestingModule();
    }
  });

  it('con GPS y con conexión abre la ruta al tocar, sin preguntar', async () => {
    const { raiz } = await montar({ destino: punto });
    boton(raiz).click();
    await vi.waitFor(() => expect(abrirUrl).toHaveBeenCalledOnce());
    expect(abrirUrl).toHaveBeenCalledWith(urlRuta(punto));
    expect(create).not.toHaveBeenCalled();
  });

  it('con ubicación aproximada avisa antes; cancelar no abre y continuar abre una vez', async () => {
    const { f, raiz } = await montar({ destino: punto, aproximada: true });
    respuesta = 'cancel';
    boton(raiz).click();
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(create.mock.calls[0][0].message).toBe('Esta ubicación es aproximada, confírmala antes de ir.');
    await vi.waitFor(() => expect(f.componentInstance.abriendo()).toBe(false)); // el diálogo ya se cerró
    expect(abrirUrl).not.toHaveBeenCalled();

    respuesta = 'confirm';
    boton(raiz).click();
    await vi.waitFor(() => expect(abrirUrl).toHaveBeenCalledOnce());
    expect(abrirUrl).toHaveBeenCalledWith(urlRuta(punto));
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('sin conexión muestra el mensaje y la pantalla sigue en pie', async () => {
    const { f, raiz } = await montar({ destino: punto });
    await TestBed.inject(Demo).poner('sinSenal', true);
    boton(raiz).click();
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(create.mock.calls[0][0].message).toContain('Estás sin conexión');
    await vi.waitFor(() => expect(abrirUrl).toHaveBeenCalledOnce());
    await f.whenStable();
    expect(boton(raiz)).toBeTruthy();
  });

  it('si no se pudo abrir el mapa lo dice y deja las coordenadas a la vista', async () => {
    const { f, raiz } = await montar({ destino: punto });
    abrirUrl.mockImplementation(() => {
      throw new Error('sin app');
    });
    boton(raiz).click();
    await vi.waitFor(() => expect(raiz.querySelector('ui-banner')).not.toBeNull());
    await f.whenStable();
    expect(texto(raiz.querySelector('ui-banner')!)).toContain('No se pudo abrir la app de mapas');
    expect(texto(raiz)).toContain('-3.25800, -79.95500');
  });

  it('«Abrir en otra app de mapas» solo existe en el teléfono y abre geo:', async () => {
    const navegador = await montar({ destino: punto });
    expect(texto(navegador.raiz)).not.toContain('otra app de mapas');
    TestBed.resetTestingModule();

    const { raiz } = await montar({ destino: punto }, true);
    const otra = [...raiz.querySelectorAll('button')].find((b) => texto(b) === 'Abrir en otra app de mapas')!;
    expect(otra).toBeTruthy();
    otra.click();
    await vi.waitFor(() => expect(abrirUrl).toHaveBeenCalledOnce());
    expect(abrirUrl).toHaveBeenCalledWith(urlGeo(punto));
  });
});

describe('«Cómo llegar» en el detalle de revisión', () => {
  const reporte = (extra: Partial<ReporteRevision> = {}): ReporteRevision => ({
    id: '3f2b8c1e-5a47-4d9e-9b61-0c7e2d4a8f15',
    tipo_criadero: 'TANQUE',
    ubicacion: { lat: -3.258, lng: -79.955 },
    tiene_foto: false,
    simulado: false,
    creado_en: '2026-12-20T19:00:00.000Z',
    estado: 'RECIBIDO',
    ...extra,
  });

  async function abrir(r: ReporteRevision) {
    preparar([
      { provide: ApiRevision, useValue: { bandeja: vi.fn(), cambiar: vi.fn(), foto: vi.fn() } },
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: r.id }) } } },
      { provide: ActionSheetController, useValue: { create: async () => ({ present: async () => undefined }) } },
    ]);
    TestBed.inject(Sesion).usar(tokenDePrueba('SUPERVISOR', '3'));
    TestBed.inject(Bandeja).abierto.set(r);
    const f = TestBed.createComponent(DetalleRevisionPage);
    await f.whenStable();
    return f.nativeElement as HTMLElement;
  }

  it('el botón va antes de los cambios de estado y las coordenadas salen con 3 decimales', async () => {
    const raiz = await abrir(reporte());
    const boton = raiz.querySelector<HTMLButtonElement>('app-como-llegar button.ui-boton--principal')!;
    expect(texto(boton)).toBe('Cómo llegar');
    expect(texto(raiz.querySelector('app-como-llegar')!)).toContain('Ubicación aproximada (unos 100 m): -3.258, -79.955');
    expect(boton.compareDocumentPosition(raiz.querySelector('.acciones')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('un reporte con GPS abre la ruta directo y uno con ubicación aproximada avisa primero', async () => {
    let raiz = await abrir(reporte());
    raiz.querySelector<HTMLButtonElement>('app-como-llegar button.ui-boton--principal')!.click();
    await vi.waitFor(() => expect(abrirUrl).toHaveBeenCalledWith(urlRuta(punto)));
    expect(create).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    raiz = await abrir(reporte({ ubicacion_aproximada: true }));
    respuesta = 'cancel';
    raiz.querySelector<HTMLButtonElement>('app-como-llegar button.ui-boton--principal')!.click();
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(create.mock.calls[0][0].message).toContain('aproximada');
    expect(abrirUrl).not.toHaveBeenCalled();
  });

  it('también está en un reporte ya cerrado', async () => {
    const raiz = await abrir(reporte({ estado: 'ATENDIDO', motivo: 'VISITADO' }));
    expect(raiz.querySelector('app-como-llegar button')).not.toBeNull();
  });
});

describe('«Cómo llegar» en la ficha de la ovitrampa', () => {
  const trampa: Trampa = {
    objeto_id: '9f2c7d10-3b6a-4e58-8d21-5a4c1b7e9f03',
    nombre: 'OV-01',
    tipo: 'OVITRAMPA',
    estado: 'ACTIVO',
    zona_id: 'z1',
    ubicacion: { type: 'Point', coordinates: [-79.95543, -3.25812] },
  };

  async function abrir(guardada: Trampa | undefined) {
    preparar([
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: Trampas, useValue: { buscar: async () => guardada } },
      { provide: Sincronizador, useValue: { pendientes: () => 0, rechazadas: () => 0, ultimoEnvio: () => null, enviando: () => false, fallo: () => null, propias: async () => [], sincronizar: async () => undefined } },
    ]);
    TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '7'));
    const f = TestBed.createComponent(InspeccionPage);
    f.componentRef.setInput('objetoId', trampa.objeto_id);
    await f.componentInstance.ionViewWillEnter();
    await f.whenStable();
    return f.nativeElement as HTMLElement;
  }

  it('va discreto, como texto, con las coordenadas de la ovitrampa con 5 decimales', async () => {
    const raiz = await abrir(trampa);
    const tarjeta = raiz.querySelector('section.destino')!;
    expect(tarjeta).not.toBeNull();
    expect(texto(tarjeta)).toContain('Ubicación de la ovitrampa');
    expect(tarjeta.querySelector('.ui-boton--principal, .ui-boton--secundario')).toBeNull();
    expect(texto(tarjeta.querySelector('button.ui-boton--texto')!)).toBe('Cómo llegar');
    expect(texto(tarjeta)).toContain('Coordenadas: -3.25812, -79.95543');
  });

  it('al tocarlo abre la ruta hacia la ovitrampa (en el orden latitud, longitud)', async () => {
    const raiz = await abrir(trampa);
    raiz.querySelector<HTMLButtonElement>('section.destino button.ui-boton--texto')!.click();
    await vi.waitFor(() => expect(abrirUrl).toHaveBeenCalledOnce());
    expect(abrirUrl).toHaveBeenCalledWith('https://www.google.com/maps/dir/?api=1&destination=-3.25812,-79.95543');
  });

  it('si la ovitrampa no está en la ruta guardada no hay tarjeta', async () => {
    const raiz = await abrir(undefined);
    expect(raiz.querySelector('section.destino')).toBeNull();
    expect(raiz.querySelector('app-como-llegar')).toBeNull();
  });
});
