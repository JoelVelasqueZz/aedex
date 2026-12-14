import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Tema } from '../../core/tema';
import { DENSIDAD, EJEMPLO, VIVIENDAS_DE_FOCO } from './ejemplo';
import { Mapa } from './mapa';

const API = 'http://127.0.0.1:8080/api';

describe('Mapa', () => {
  let vista: ComponentFixture<Mapa>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const $ = <T extends Element = HTMLElement>(s: string) => el().querySelector<T & HTMLElement>(s)!;
  const todos = (s: string) => [...el().querySelectorAll<HTMLElement>(s)];
  const texto = () => el().textContent!.replace(/\s+/g, ' ');

  // jsdom no calcula tamaños: sin esto Leaflet no encuadra
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  });
  afterEach(() => vi.restoreAllMocks());

  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
    await new Promise((r) => setTimeout(r));
  };
  const pedida = (ruta: string): TestRequest => api.expectOne((r) => r.urlWithParams.startsWith(`${API}${ruta}`));
  const responder = async (geobase: object = EJEMPLO, densidad: object = DENSIDAD) => {
    const g = pedida('/geolab/geojson');
    g.flush(geobase);
    pedida('/geolab/barrios/densidad').flush({ simulado: true, aviso: 'x', datos: densidad });
    await asentar();
    return g.request.urlWithParams;
  };
  const crear = async ({ umbrales = true, datos = true } = {}) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Mapa);
    vista.autoDetectChanges();
    await asentar();
    const u = pedida('/notificaciones/umbrales');
    if (umbrales) u.flush({ media: 20, alta: 50 });
    else u.flush({}, { status: 503, statusText: 'x' });
    if (datos) await responder();
  };
  const cambiar = async (selector: string, valor: string) => {
    const campo = $<HTMLInputElement>(selector) as HTMLInputElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('change'));
    await asentar();
  };
  const pulsar = async (e: HTMLElement) => {
    e.click();
    await asentar();
  };
  const boton = (nombre: string) => todos('button').find((b) => b.textContent!.trim() === nombre)!;
  // Sin los que Leaflet está desvaneciendo
  const rotulos = () => todos('.nombre-barrio').filter((e) => e.style.opacity !== '0');

  it('colorea por densidad, con leyenda y unidades, y permite cambiar la métrica', async () => {
    await crear();
    expect(texto()).toContain('Datos simulados con fines académicos.');
    expect($('.leyenda').textContent).toContain('focos/km²');
    expect(todos('path[class*="coro-"]').length).toBe(2);
    await cambiar('#metrica', 'huevos');
    expect($('.leyenda').textContent).toContain('huevos');
    expect($('.leyenda').textContent).toContain('0 a 22');
  });

  it('los nombres de barrio siguen puestos, sin repetirse, al hacer zoom y al recolorear', async () => {
    await crear();
    const mapa = (vista.componentInstance as any).dibujo().mapa;
    const acercar = async (niveles: number) => {
      const antes = mapa.getZoom();
      mapa.setZoom(antes + niveles, { animate: false });
      await asentar();
      expect(mapa.getZoom()).toBe(antes + niveles);
    };
    expect(rotulos()).toHaveLength(2);
    await acercar(1);
    expect(rotulos()).toHaveLength(2);
    await cambiar('#metrica', 'huevos');
    await acercar(-1);
    expect(rotulos()).toHaveLength(2);
  });

  it('focos por encima de ovitrampas y ambos por encima de las viviendas', async () => {
    await crear();
    const z = (nombre: string) => Number($(`.leaflet-${nombre}-pane`).style.zIndex);
    expect(z('focos')).toBeGreaterThan(z('ovitrampas'));
    expect(z('ovitrampas')).toBeGreaterThan(z('viviendas'));
    expect(z('viviendas')).toBeGreaterThan(z('barrios'));
    expect($('.punto-focos.sev-alta')).toBeTruthy();
    expect($('.punto-focos.sev-baja')).toBeTruthy();
    expect($('.punto-ovitrampas.vacia')).toBeTruthy();
    expect(todos('.marker-cluster')).toHaveLength(0);
  });

  it('las viviendas vienen apagadas y con poco zoom solo avisan', async () => {
    await crear();
    expect($<HTMLInputElement>('#capa-viviendas').checked).toBe(false);
    await pulsar($('#capa-viviendas'));
    expect(texto()).toContain('Acerca el mapa para ver las viviendas');
    expect(todos('path.vivienda')).toHaveLength(0);
  });

  it('sin umbrales lo avisa y sigue dibujando', async () => {
    await crear({ umbrales: false });
    expect(texto()).toContain('Sin umbrales');
    expect(todos('.punto-focos')).toHaveLength(2);
    expect(todos('[class*="sev-"]')).toHaveLength(0);
  });

  it('un filtro pide al servidor, muestra etiqueta y contador, y «Limpiar» lo quita', async () => {
    await crear();
    expect($('[aria-live]').textContent).toContain('2 focos');
    await cambiar('#huevos-min', '50');
    const url = await responder({ ...EJEMPLO, features: EJEMPLO.features.filter((f) => f.id !== 'foco-02') });
    expect(url).toContain('huevos_min=50');
    expect($('.etiquetas').textContent).toContain('Huevos: 50 o más');
    expect($('[aria-live]').textContent).toContain('1 foco ');
    await pulsar(boton('Limpiar'));
    expect(await responder()).not.toContain('huevos_min');
    expect(todos('.etiquetas button')).toHaveLength(0);
  });

  it('un rango imposible no llega al servidor', async () => {
    await crear();
    await cambiar('#desde', '2026-12-05');
    await responder();
    await cambiar('#hasta', '2026-12-01');
    expect($('[role=alert]').textContent).toContain('fecha');
    api.verify();
  });

  it('si ningún punto cumple los filtros lo dice', async () => {
    await crear();
    await cambiar('#huevos-min', '900');
    await responder({ ...EJEMPLO, features: EJEMPLO.features.filter((f) => f.properties.capa === 'barrios') });
    expect(texto()).toContain('Nada cumple estos filtros');
  });

  it('la ficha del barrio muestra solo agregados', async () => {
    await crear();
    await cambiar('#buscar', 'Centro (simulado)');
    await pulsar(boton('Buscar'));
    const ficha = $('.ficha').textContent!.replace(/\s+/g, ' ');
    expect(ficha).toContain('2 km²');
    expect(ficha).toContain('Ovitrampas con focos');
    expect(ficha).toContain('86');
    expect(ficha).not.toContain('viv-0');
    expect(boton('Ajustar a este barrio')).toBeTruthy();
    expect(texto()).not.toContain('positiva');
  });

  it('avisa si el buscador no encuentra nada', async () => {
    await crear();
    await cambiar('#buscar', 'zzz');
    await pulsar(boton('Buscar'));
    expect(texto()).toContain('No hay ningún barrio ni ovitrampa con ese nombre');
  });

  it('radio de intervención: lista las viviendas y exporta el CSV', async () => {
    await crear();
    await pulsar($('#modo-radio'));
    api.expectOne(`${API}/geolab/intervencion?radio=200`).flush({ datos: { viviendas_unicas: 9, en_mas_de_un_radio: 1, focos: [] } });
    await asentar();
    expect(texto()).toContain('9 viviendas');
    await pulsar($('.punto-focos.sev-alta'));
    api.expectOne(`${API}/geolab/focos/foco-01/viviendas?radio=200`).flush({ datos: VIVIENDAS_DE_FOCO });
    await asentar();
    expect(todos('.resultado .lista li')).toHaveLength(2);
    expect($('.resultado').textContent).toContain('viv-002');
    expect(todos('path.radio')).toHaveLength(1);
    expect(todos('path.vivienda-en-radio')).toHaveLength(2);

    let nombre = '';
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      nombre = this.download;
    });
    await pulsar(boton('Exportar CSV'));
    expect(nombre).toBe('SIMULADO-viviendas-foco-01.csv');
  });

  it('ovitrampas cercanas: usa el centro del mapa con el teclado y muestra distancias', async () => {
    await crear();
    await pulsar($('#modo-cercanas'));
    await cambiar('#cuantas', '3');
    await pulsar(boton('Usar el centro del mapa'));
    const p = pedida('/geolab/ovitrampas/cercanas');
    expect(p.request.urlWithParams).toContain('limite=3');
    p.flush({ datos: [{ id: 'ovi-01', barrio_id: 'barrio-01', distancia_m: 87.4, ubicacion: { type: 'Point', coordinates: [-79.956, -3.261] } }] });
    await asentar();
    expect($('.resultado').textContent).toContain('ovi-01');
    expect($('.resultado').textContent).toContain('87 m');
    expect(todos('path.hacia-cercana')).toHaveLength(1);
  });

  it('un cantón sin datos deshabilita todo, lo dice y no pide nada', async () => {
    await crear();
    await cambiar('#canton', 'huaquillas');
    expect(texto()).toContain('Huaquillas: sin datos todavía');
    for (const g of todos('fieldset')) expect((g as HTMLFieldSetElement).disabled).toBe(true);
    expect(todos('.punto')).toHaveLength(0);
    api.verify();
    await cambiar('#canton', 'machala');
    expect(todos('.punto-focos')).toHaveLength(2);
  });

  it('cambia las teselas con el tema, con la atribución visible', async () => {
    await crear();
    const atribucion = () => $('.leaflet-control-attribution').textContent;
    expect(atribucion()).toContain('Stadia Maps');
    TestBed.inject(Tema).elegir('oscuro');
    await asentar();
    expect(atribucion()).toContain('OpenStreetMap');
    TestBed.inject(Tema).elegir('sistema');
  });

  it('mientras carga lo dice; si falla deja reintentar', async () => {
    await crear({ datos: false });
    expect(texto()).toContain('Cargando');
    pedida('/geolab/geojson').flush({}, { status: 503, statusText: 'x' });
    pedida('/geolab/barrios/densidad').flush({ datos: DENSIDAD });
    await asentar();
    expect($('[role=alert]').textContent).toContain('No se pudo cargar el mapa');
    await pulsar(boton('Reintentar'));
    await responder();
    expect(todos('.punto-focos')).toHaveLength(2);
  });

  it('en móvil, filtros y capas se pliegan', async () => {
    await crear();
    const b = boton('Filtros y capas');
    expect(b.getAttribute('aria-expanded')).toBe('false');
    await pulsar(b);
    expect(b.getAttribute('aria-expanded')).toBe('true');
  });
});
