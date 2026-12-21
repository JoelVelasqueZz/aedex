import { TestBed } from '@angular/core/testing';
import { AlertController } from '@ionic/angular';
import { ComoLlegar, avisoAntesDeAbrir, posicionValida, textoCoordenadas, urlGeo, urlRuta } from './como-llegar';
import { Demo } from './demo/demo';

const punto = { lat: -3.258, lng: -79.955 };
const TEXTO_APROXIMADA = 'Esta ubicación es aproximada, confírmala antes de ir.';

describe('enlaces de «Cómo llegar»', () => {
  it('la ruta de Google Maps lleva solo el destino, con latitud y longitud en ese orden', () => {
    expect(urlRuta(punto)).toBe('https://www.google.com/maps/dir/?api=1&destination=-3.258,-79.955');
  });

  it('geo: lleva solo el punto, para que Android deje elegir la app de mapas', () => {
    expect(urlGeo(punto)).toBe('geo:-3.258,-79.955?q=-3.258,-79.955');
  });

  it('no escribe ceros de más ni pasa de 6 decimales', () => {
    expect(urlRuta({ lat: -3.2581234567, lng: -79.9554 })).toBe('https://www.google.com/maps/dir/?api=1&destination=-3.258123,-79.9554');
    expect(urlGeo({ lat: -3.2, lng: -79.9 })).toBe('geo:-3.2,-79.9?q=-3.2,-79.9');
  });

  it('las coordenadas en texto llevan los decimales que se piden', () => {
    expect(textoCoordenadas({ lat: -3.25812, lng: -79.95543 }, 3)).toBe('-3.258, -79.955');
    expect(textoCoordenadas({ lat: -3.25812, lng: -79.95543 }, 5)).toBe('-3.25812, -79.95543');
  });
});

describe('posicionValida', () => {
  it('acepta dos números finitos dentro de rango', () => {
    expect(posicionValida(punto)).toBe(true);
    expect(posicionValida({ lat: 90, lng: -180 })).toBe(true);
  });

  it('rechaza lo que falta, lo que no es número y lo que se sale de rango', () => {
    for (const malo of [
      null, undefined, {}, { lat: -3.2 }, { lng: -79.9 },
      { lat: NaN, lng: -79.9 }, { lat: -3.2, lng: Infinity },
      { lat: '-3.2', lng: '-79.9' }, { lat: 91, lng: 0 }, { lat: 0, lng: -181 },
    ]) {
      expect(posicionValida(malo as never), JSON.stringify(malo)).toBe(false);
    }
  });
});

describe('aviso antes de abrir el mapa', () => {
  it('con GPS y con conexión no dice nada', () => {
    expect(avisoAntesDeAbrir({ aproximada: false, conectado: true })).toBeNull();
  });

  it('con ubicación aproximada avisa y deja continuar', () => {
    const a = avisoAntesDeAbrir({ aproximada: true, conectado: true })!;
    expect(a.mensaje).toBe(TEXTO_APROXIMADA);
    expect(a.continuar).toBe('Continuar');
  });

  it('sin conexión lo dice claro y deja abrir igual', () => {
    const a = avisoAntesDeAbrir({ aproximada: false, conectado: false })!;
    expect(a.mensaje).toContain('Estás sin conexión');
    expect(a.mensaje).toContain('mapa de la zona descargado');
    expect(a.continuar).toBe('Abrir igual');
  });

  it('con las dos cosas a la vez es un solo aviso con las dos frases', () => {
    const a = avisoAntesDeAbrir({ aproximada: true, conectado: false })!;
    expect(a.mensaje).toContain(TEXTO_APROXIMADA);
    expect(a.mensaje).toContain('Estás sin conexión');
  });
});

describe('ComoLlegar', () => {
  let respuesta = 'confirm';
  const create = vi.fn();
  const abrirUrl = vi.fn();

  function preparar() {
    create.mockReset();
    create.mockImplementation(async () => ({ present: async () => undefined, onDidDismiss: async () => ({ role: respuesta }) }));
    abrirUrl.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: AlertController, useValue: { create } }] });
    const como = TestBed.inject(ComoLlegar);
    como.abrirUrl = abrirUrl;
    return como;
  }

  beforeEach(() => {
    localStorage.clear();
    respuesta = 'confirm';
  });

  it('con GPS y con conexión abre la ruta directo, sin preguntar', async () => {
    const como = preparar();
    expect(await como.abrir(punto, { aproximada: false })).toBe('abierto');
    expect(create).not.toHaveBeenCalled();
    expect(abrirUrl).toHaveBeenCalledOnce();
    expect(abrirUrl).toHaveBeenCalledWith(urlRuta(punto));
  });

  it('con ubicación aproximada avisa antes: cancelar no abre nada', async () => {
    respuesta = 'cancel';
    const como = preparar();
    expect(await como.abrir(punto, { aproximada: true })).toBe('cancelado');
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0]).toMatchObject({ header: 'Ubicación aproximada', message: TEXTO_APROXIMADA });
    expect(abrirUrl).not.toHaveBeenCalled();
  });

  it('con ubicación aproximada, continuar abre la ruta una sola vez', async () => {
    const como = preparar();
    expect(await como.abrir(punto, { aproximada: true })).toBe('abierto');
    expect(abrirUrl).toHaveBeenCalledOnce();
    expect(abrirUrl).toHaveBeenCalledWith(urlRuta(punto));
  });

  it('sin conexión muestra un mensaje claro, no falla y deja abrir igual', async () => {
    const como = preparar();
    await TestBed.inject(Demo).poner('sinSenal', true);
    expect(await como.abrir(punto, { aproximada: false })).toBe('abierto');
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0].message).toContain('Estás sin conexión');
    expect(create.mock.calls[0][0].buttons.map((b: { text: string }) => b.text)).toEqual(['Cancelar', 'Abrir igual']);
    expect(abrirUrl).toHaveBeenCalledOnce();
  });

  it('sin conexión y con ubicación aproximada sale un solo diálogo', async () => {
    const como = preparar();
    await TestBed.inject(Demo).poner('sinSenal', true);
    await como.abrir(punto, { aproximada: true });
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0].message).toContain(TEXTO_APROXIMADA);
    expect(create.mock.calls[0][0].message).toContain('Estás sin conexión');
  });

  it('si no hay forma de abrir el mapa lo dice en el resultado y no lanza el error', async () => {
    const como = preparar();
    abrirUrl.mockImplementation(() => {
      throw new Error('sin app');
    });
    expect(await como.abrir(punto, { aproximada: false })).toBe('fallo');
  });

  it('«otra app de mapas» abre geo:', async () => {
    const como = preparar();
    expect(await como.abrir(punto, { aproximada: false, esquema: 'geo' })).toBe('abierto');
    expect(abrirUrl).toHaveBeenCalledWith(urlGeo(punto));
  });

  it('en el navegador abre otra pestaña sin dar acceso a la app', () => {
    preparar();
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
    // Un servicio nuevo, sin el sustituto de la prueba
    const limpio = TestBed.runInInjectionContext(() => new ComoLlegar());
    expect(limpio.nativo).toBe(false);
    limpio.abrirUrl('https://ejemplo.test/');
    expect(abrir).toHaveBeenCalledWith('https://ejemplo.test/', '_blank', 'noopener');
    abrir.mockRestore();
  });
});
