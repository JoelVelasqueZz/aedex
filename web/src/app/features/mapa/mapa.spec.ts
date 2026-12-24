import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Canton } from '../../core/canton';
import { sinDatosEn } from '../../testing/pruebas';
import { Simulado } from '../../core/simulado';
import { descargas } from '../../core/csv';
import { Preferencias } from '../../core/preferencias';
import { Tema } from '../../core/tema';
import { DENSIDAD, EJEMPLO, VIVIENDAS_DE_FOCO } from './ejemplo';
import { Mapa } from './mapa';

const API = 'http://127.0.0.1:8080/api';

/** Registro de ovitrampas: `ovi-02` y `ovi-03` están; el resto de nombres no. */
const TRAMPAS = ['ovi-01', 'ovi-02', 'ovi-03'].map((nombre, i) => ({ id: `uuid-${i}`, nombre, tipo: 'OVITRAMPA', estado: 'ACTIVO' }));
const LEIDAS = [{ nombre: 'ovi-01', huevos: 78 }, { nombre: 'ovi-02', huevos: 0 }];
const inspeccion = ({ nombre, huevos, fecha = '2026-11-24T13:00:00.000Z' }: { nombre: string; huevos: number; fecha?: string }) => ({
  objeto_id: TRAMPAS.find((t) => t.nombre === nombre)?.id ?? 'uuid-ajeno',
  timestamp: fecha,
  formulario: { huevos },
});

describe('Mapa', () => {
  let vista: ComponentFixture<Mapa>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const $ = <T extends Element = HTMLElement>(s: string) => el().querySelector<T & HTMLElement>(s)!;
  const todos = (s: string) => [...el().querySelectorAll<HTMLElement>(s)];
  const texto = () => el().textContent!.replace(/\s+/g, ' ');

  // jsdom no calcula tamaños: sin esto Leaflet no encuadra
  beforeEach(() => {
    // Un miércoles con los dos focos del ejemplo en los últimos 7 días
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-25T15:00:00Z') });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    trampas = TRAMPAS;
  });

  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
    await new Promise((r) => setTimeout(r));
  };
  const pedida = (ruta: string): TestRequest => api.expectOne((r) => r.urlWithParams.startsWith(`${API}${ruta}`));
  /** Contesta la unión de inspecciones y ovitrampas; sin nada que contestar no hace nada. */
  const responderLecturas = async (leidas: { nombre: string; huevos: number; fecha?: string }[] = LEIDAS, estado = 200) => {
    for (const p of api.match((r) => r.url.startsWith(`${API}/objetos`))) p.flush(trampas);
    for (const p of api.match((r) => r.url === `${API}/zonas`)) p.flush([{ id: 'z-1', nombre: 'Zona nueva', parroquia: 'Machala' }]);
    for (const p of api.match((r) => r.url === `${API}/inspecciones`)) {
      if (estado !== 200) p.flush({}, { status: estado, statusText: 'x' });
      else p.flush(leidas.map(inspeccion), { headers: { 'X-Total-Count': String(leidas.length) } });
    }
    await asentar();
  };
  const responder = async (geobase: object = EJEMPLO, densidad: object = DENSIDAD) => {
    const g = pedida('/geolab/geojson');
    g.flush(geobase);
    pedida('/geolab/barrios/densidad').flush({ simulado: true, aviso: 'x', datos: densidad });
    await asentar();
    if (contestarLecturas) await responderLecturas();
    return g.request.urlWithParams;
  };
  let trampas: object[] = TRAMPAS;
  let contestarLecturas = true;
  const crear = async ({ umbrales = true, datos = true, lecturas = true } = {}) => {
    contestarLecturas = lecturas;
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

  it('«ver en el mapa» centra en el punto pedido y lo rotula', async () => {
    const queryParamMap = convertToParamMap({ lat: '-3.2581', lng: '-79.9554', etiqueta: 'Alerta de prueba' });
    TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { queryParamMap } } });
    await crear();
    const mapa = (vista.componentInstance as any).dibujo().mapa;
    expect(mapa.getCenter().lat).toBeCloseTo(-3.2581, 3);
    expect(mapa.getZoom()).toBe(17);
    expect(el().querySelector('path.enfoque')).toBeTruthy();
    expect(texto()).toContain('Alerta de prueba');
  });

  it('colorea por densidad, con leyenda y unidades, y permite cambiar la métrica', async () => {
    await crear();
    expect(texto()).toContain('Datos simulados con fines académicos.');
    expect($('.leyenda').textContent).toContain('focos/km²');
    expect(todos('path[class*="coro-"]').length).toBe(2);
    await cambiar('#metrica', 'huevos');
    expect($('.leyenda').textContent).toContain('huevos');
    expect($('.leyenda').textContent).toContain('0–25');
    expect($('.leyenda').textContent!.match(/huevos/g)).toHaveLength(1);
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
    expect($('.contador-capas').textContent).toContain('1 de 2 leídas con huevos');
    expect($('.contador-capas').closest('.leyenda-compacta')).toBeTruthy();
    await cambiar('#huevos-min', '50');
    const url = await responder({ ...EJEMPLO, features: EJEMPLO.features.filter((f) => f.id !== 'foco-02') });
    expect(url).toContain('huevos_min=50');
    expect($('.etiquetas').textContent).toContain('Huevos: 50 o más');
    expect($('.contador-capas').textContent).toContain('1 foco ');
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
    const restaurar = sinDatosEn('atahualpa');
    try {
      await crear();
      TestBed.inject(Canton).elegir('atahualpa');
      await asentar();
      expect(texto()).toContain('Atahualpa: sin datos todavía');
      expect(todos('fieldset').length).toBeGreaterThan(0);
      for (const g of todos('fieldset')) expect((g as HTMLFieldSetElement).disabled).toBe(true);
      expect(todos('.punto')).toHaveLength(0);
      // Hacer zoom no debe traer de vuelta los puntos de Machala
      const mapa = (vista.componentInstance as any).dibujo().mapa;
      mapa.setZoom(mapa.getZoom() + 1, { animate: false });
      await asentar();
      expect(todos('.punto')).toHaveLength(0);
      api.verify();
      TestBed.inject(Canton).elegir('machala');
      await asentar();
      expect(todos('.punto-focos')).toHaveLength(2);
    } finally {
      restaurar();
    }
  });

  it('un cantón sin lecturas no deshabilita nada, lo dice y no pide nada', async () => {
    await crear();
    TestBed.inject(Canton).elegir('atahualpa');
    await asentar();
    expect(texto()).toContain('Atahualpa: sin lecturas en este periodo.');
    for (const g of todos('fieldset')) expect((g as HTMLFieldSetElement).disabled).toBe(false);
    expect(todos('.punto')).toHaveLength(0);
    // Hacer zoom no debe traer de vuelta los puntos de Machala
    const mapa = (vista.componentInstance as any).dibujo().mapa;
    mapa.setZoom(mapa.getZoom() + 1, { animate: false });
    await asentar();
    expect(todos('.punto')).toHaveLength(0);
    api.verify();
    TestBed.inject(Canton).elegir('machala');
    await asentar();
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
    // Un fallo no es un cero
    expect($('.contador-capas').textContent).toContain('Sin datos');
    expect($('.contador-capas').textContent).not.toMatch(/\d/);
    await pulsar(boton('Reintentar'));
    await responder();
    expect(todos('.punto-focos')).toHaveLength(2);
  });

  const panel = () => $('#panel-mapa');
  const riel = (id: string) => $<HTMLButtonElement>(`#riel-${id}`);

  it('siempre abre en Prioridades, que dice dónde actuar', async () => {
    for (let vez = 0; vez < 2; vez++) {
      await crear();
      expect(panel().hidden).toBe(false);
      expect(riel('prioridades').getAttribute('aria-expanded')).toBe('true');
      expect($('app-prioridades h2').textContent).toContain('Empieza por');
      expect($('app-prioridades .fila').textContent).toContain('78');
      TestBed.resetTestingModule();
    }
  });

  it('el riel abre un panel a la vez y el mismo botón lo cierra', async () => {
    localStorage.setItem('vt-panel-preferencias', JSON.stringify({ mapaVisto: true }));
    await crear();
    expect(todos('.riel button').map((b) => b.getAttribute('aria-label'))).toEqual(['Prioridades', 'Capas', 'Filtros', 'Herramientas', 'Leyenda', 'Acerca de los datos']);
    expect(todos('.riel .rotulo').map((r) => r.textContent)).toEqual(['Prioridades', 'Capas', 'Filtros', 'Herramientas', 'Leyenda', 'Acerca de los datos']);
    await pulsar(riel('filtros'));
    expect(panel().hidden).toBe(false);
    expect($('#panel-filtros').hidden).toBe(false);
    expect($('#panel-capas').hidden).toBe(true);
    await pulsar(riel('leyenda'));
    expect($('.leyenda-completa').closest('[hidden]')).toBeNull();
    expect(todos('.riel [aria-expanded=true]')).toHaveLength(1);
    await pulsar(riel('leyenda'));
    expect(panel().hidden).toBe(true);
  });

  describe('paneles plegables', () => {
    const asa = (cual: 'panel' | 'muelle') => $<HTMLButtonElement>(`.asa-${cual}`);
    const muelle = () => $('#muelle-mapa');
    const atajo = async (mas: KeyboardEventInit = {}) => {
      const e = new KeyboardEvent('keydown', { key: 'p', altKey: true, bubbles: true, cancelable: true, ...mas });
      (document.activeElement ?? document.body).dispatchEvent(e);
      await asentar();
      return e;
    };

    it('cada uno se pliega con su botón y deja una pestaña con su nombre para volver a abrirlo', async () => {
      await crear();
      for (const [cual, seccion, nombre] of [['panel', panel, 'Prioridades'], ['muelle', muelle, 'Semanas y leyenda']] as const) {
        expect(asa(cual).getAttribute('aria-expanded')).toBe('true');
        expect(asa(cual).getAttribute('aria-controls')).toBe(seccion().id);
        await pulsar(asa(cual));
        expect(seccion().hidden).toBe(true);
        expect(asa(cual).getAttribute('aria-expanded')).toBe('false');
        expect(asa(cual).textContent).toContain(nombre);
        expect(asa(cual).getAttribute('aria-label')).toContain(nombre);
        await pulsar(asa(cual));
        expect(seccion().hidden).toBe(false);
      }
    });

    it('plegar no cambia lo elegido: ni el panel, ni la semana, ni la ovitrampa', async () => {
      await crear();
      await pulsar(riel('capas'));
      await pulsar(riel('prioridades'));
      await pulsar($('app-prioridades .fila'));
      await pulsar(todos('.semana').at(-2)!);
      const antes = [$('.periodo').textContent, $('app-ficha-ovitrampa').textContent, $('.semana[aria-pressed=true]').textContent];
      await atajo();
      expect([panel().hidden, muelle().hidden]).toEqual([true, true]);
      await atajo();
      expect([panel().hidden, muelle().hidden]).toEqual([false, false]);
      expect([$('.periodo').textContent, $('app-ficha-ovitrampa').textContent, $('.semana[aria-pressed=true]').textContent]).toEqual(antes);
      expect(riel('prioridades').getAttribute('aria-expanded')).toBe('true');
    });

    it('«Ocultar paneles» pliega los dos aunque uno ya lo esté, y luego muestra los dos', async () => {
      await crear();
      await pulsar(asa('panel'));
      await pulsar(boton('Ocultar paneles'));
      expect([panel().hidden, muelle().hidden]).toEqual([true, true]);
      expect(todos('[role=status]').some((x) => x.textContent!.includes('Paneles ocultos'))).toBe(true);
      await pulsar(boton('Mostrar paneles'));
      expect([panel().hidden, muelle().hidden]).toEqual([false, false]);
    });

    it('el atajo no salta al escribir, y nadie se queda con el foco en un panel oculto', async () => {
      await crear();
      await atajo({ altKey: false });
      await atajo({ ctrlKey: true });
      expect(panel().hidden).toBe(false);
      document.body.append(el());
      $('app-prioridades .fila').focus();
      const e = await atajo();
      expect(e.defaultPrevented).toBe(true);
      expect(panel().hidden).toBe(true);
      expect(document.activeElement).toBe($('.alternar-paneles'));
    });

    it('en modo sala también, y «Simulado» sigue a la vista', async () => {
      await crear();
      await pulsar(boton('Modo sala'));
      await atajo();
      expect([panel().hidden, muelle().hidden]).toEqual([true, true]);
      expect($('.chip-simulado').closest('[hidden]')).toBeNull();
      expect($('app-pie-demo').closest('[hidden]')).toBeNull();
    });
  });

  it('las pestañas cambian entre Capas, Filtros y Mapa base', async () => {
    await crear();
    expect(todos('[role=tab]').map((t) => t.textContent!.trim())).toEqual(['Capas', 'Filtros', 'Mapa base']);
    await pulsar($('#pestana-base'));
    expect($('#panel-base').hidden).toBe(false);
    expect($('#panel-capas').hidden).toBe(true);
    expect($('#panel-base').textContent).toContain('no se pueden apagar');
  });

  it('el estilo del mapa base se elige y se guarda, sin cambiar el tema', async () => {
    await crear();
    await pulsar($('#base-oscuro'));
    expect(TestBed.inject(Preferencias).valor().mapaBase).toBe('oscuro');
    expect($('.leaflet-tile-pane img').getAttribute('src')).toContain('dark');
    expect(TestBed.inject(Tema).oscuro()).toBe(false);
  });

  it('al abrir usa las capas guardadas en Ajustes', async () => {
    localStorage.setItem('vt-panel-preferencias', JSON.stringify({ capas: { focos: false } }));
    await crear();
    expect($<HTMLInputElement>('#capa-focos').checked).toBe(false);
    expect(todos('.punto-focos')).toHaveLength(0);
  });

  it('«Acerca de los datos» dice que es simulada, su periodo y que no hay fecha de generación', async () => {
    await crear();
    await pulsar(riel('info'));
    const info = $('.acerca').textContent!.replace(/\s+/g, ' ');
    expect(info).toContain('SIMULADO');
    expect(info).toMatch(/\d{2}\/\d{2}\/2026 a \d{2}\/\d{2}\/2026/);
    expect(info).toContain('no se registra');
  });

  it('muestra la escala, sin coordenadas', async () => {
    await crear();
    expect($('.regla').textContent).toMatch(/\d+ (m|km)/);
    expect(texto()).not.toMatch(/\bLAT\b|\bLON\b/);
  });

  it('cuenta también las ovitrampas activas que solo están en el registro', async () => {
    trampas = [...TRAMPAS, { id: 'uuid-9', nombre: 'OV-0009', tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z-1', ubicacion: { type: 'Point', coordinates: [-79.95, -3.26] } }];
    await crear();
    expect($('.contador-capas').textContent).toContain('de 3 ovitrampas');
    expect(todos('.punto-ovitrampas')).toHaveLength(3);
    // Un filtro no la hace reaparecer donde no toca
    await cambiar('#barrio', 'barrio-02');
    await responder();
    expect((vista.componentInstance as any).ovitrampas().some((o: { id: string }) => o.id === 'OV-0009')).toBe(false);
  });

  it('la herramienta elegida sigue puesta al cerrar el panel, y el mapa lo dice', async () => {
    await crear();
    await pulsar(riel('herramientas'));
    await pulsar($('#modo-cercanas'));
    await pulsar(riel('herramientas'));
    expect($('.herramienta-activa').textContent).toContain('Ovitrampas cercanas');
  });

  it('el chip dice solo SIMULADO y el aviso completo está en «Acerca de los datos»', async () => {
    await crear();
    expect($('.chip-simulado').textContent!.trim()).toBe('SIMULADO');
    expect($('.chip-simulado').title).toContain('Datos simulados');
    expect($('.acerca').textContent).toContain('Datos simulados con fines académicos.');
  });

  describe.each([true, false])('con el interruptor en %s', (mostrar) => {
    const abrir = async () => {
      await crear();
      TestBed.inject(Simulado).usar(mostrar);
      await asentar();
    };

    it('una sola etiqueta en la pantalla, y «Acerca de los datos»; la ficha no la repite', async () => {
      await abrir();
      expect(todos('.chip-simulado')).toHaveLength(mostrar ? 1 : 0);
      expect($('.acerca').textContent!.includes('SIMULADO')).toBe(mostrar);
      await cambiar('#buscar', 'Centro (simulado)');
      await pulsar(boton('Buscar'));
      expect($('.ficha').textContent).not.toContain('SIMULADO');
      expect($('.ficha h2').textContent!.trim()).toBe('Centro');
    });

    it.each(['Centro', 'Centro (simulado)'])('el buscador encuentra el barrio por «%s»', async (texto) => {
      await abrir();
      await cambiar('#buscar', texto);
      await pulsar(boton('Buscar'));
      expect($('.ficha h2').textContent).toContain('Centro');
      expect(el().querySelector('.buscador [role=alert]')).toBeNull();
    });

    it('filtros y sugerencias usan el nombre que se ve, y el filtro sigue yendo por id', async () => {
      await abrir();
      const visto = 'Centro';
      expect(todos('#sugerencias option').map((o) => o.getAttribute('value'))).toContain(visto);
      expect(todos('#barrio option').map((o) => o.textContent!.trim())).toContain(visto);
      await cambiar('#barrio', 'barrio-01');
      expect(await responder()).toContain('barrio-01');
      expect($('.etiquetas').textContent).toContain(visto);
      expect($('.etiquetas').textContent).not.toContain('(simulado)');
    });
  });

  describe('lecturas', () => {
    const estados = () => ({ sin: todos('.punto-ovitrampas.sin-huevos').length, falta: todos('.punto-ovitrampas.sin-lectura').length, nose: todos('.punto-ovitrampas.desconocida').length });
    const con = (id: string) => ({ ...EJEMPLO, features: [...EJEMPLO.features, { ...EJEMPLO.features.find((f) => f.id === 'ovi-02')!, id }] });

    it('distingue con huevos, leída sin huevos, sin lectura y nombre que no coincide', async () => {
      await crear({ datos: false });
      const base = con('ovi-03');
      await responder({ ...base, features: [...base.features, { ...base.features.at(-1)!, id: 'OTRA' }].filter((f) => f.id !== 'foco-02') });
      expect(estados()).toEqual({ sin: 1, falta: 1, nose: 1 });
      expect($('.claves').textContent!.replace(/\s+/g, ' ')).toContain('sin lectura conocida');
    });

    it('si la consulta falla nadie sale como «sin huevos», lo dice y deja reintentar', async () => {
      await crear({ lecturas: false });
      await responderLecturas([], 503);
      expect(estados()).toEqual({ sin: 0, falta: 0, nose: 1 });
      expect(texto()).toContain('No se pudo saber qué ovitrampas se leyeron');
      await pulsar(boton('Reintentar'));
      await responderLecturas();
      expect(estados()).toEqual({ sin: 1, falta: 0, nose: 0 });
      expect(texto()).not.toContain('No se pudo saber');
    });

    it('mientras llegan las lecturas no enseña cifras a medias', async () => {
      await crear({ lecturas: false });
      expect($('app-prioridades').textContent).toContain('Contando las lecturas');
      expect($('app-prioridades').textContent).not.toContain('sin huevos');
      expect($('.contador-capas').textContent).toContain('Contando las lecturas');
      await responderLecturas();
      expect($('app-prioridades').textContent).not.toContain('Contando');
      expect($('.contador-capas').textContent).toContain('1 de 2 leídas con huevos');
    });

    it('pide todas las páginas', async () => {
      await crear({ lecturas: false });
      for (const p of api.match((r) => r.url.startsWith(`${API}/objetos`))) p.flush(TRAMPAS);
      pedida('/zonas').flush([]);
      pedida('/inspecciones').flush([], { headers: { 'X-Total-Count': '230' } });
      await asentar();
      const resto = api.match((r) => r.url === `${API}/inspecciones`);
      expect(resto.map((r) => r.request.params.get('pagina'))).toEqual(['2', '3']);
      resto.forEach((r) => r.flush([]));
    });
  });

  describe('tiempo', () => {
    it('sin focos en 7 días abre en la última semana con datos y dice cuál', async () => {
      vi.setSystemTime(new Date('2026-12-16T15:00:00Z'));
      await crear();
      expect($('.periodo').textContent).toContain('Semana 47');
      expect($('.periodo').textContent).toContain('la última con datos');
      expect(todos('.punto-focos')).toHaveLength(2);
    });

    it('«Ver en el mapa» del Resumen lo abre en esa semana; la que está en curso no es una semana pasada', async () => {
      TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { queryParamMap: convertToParamMap({ semana: '2026-11-22' }) } } });
      await crear();
      expect($('.periodo').textContent).toContain('Semana 47, 22 al 28 de noviembre');
      expect($('app-prioridades h2').textContent).toContain('Empieza por');
    });

    it('cambiar de semana no pide nada a la red y mueve focos, densidad y texto', async () => {
      await crear();
      const barras = todos('app-barra-tiempo .semana');
      expect(barras).toHaveLength(12);
      await pulsar(barras.at(-2)!);
      expect(todos('.punto-focos')).toHaveLength(0);
      expect($('.contador-capas').textContent).toContain('Sin lecturas');
      expect($('.periodo').textContent).toContain('Semana 46');
      api.verify();
      await pulsar(boton('Últimos 7 días'));
      expect(todos('.punto-focos')).toHaveLength(2);
      api.verify();
    });

    it('tocar una ovitrampa abre su ficha con sus semanas', async () => {
      await crear();
      await pulsar($('.punto-ovitrampas.sin-huevos'));
      const ficha = $('app-ficha-ovitrampa').textContent!;
      expect(ficha).toContain('ovi-02');
      expect(ficha.toLowerCase()).toContain('sin huevos');
      expect(todos('app-ficha-ovitrampa .historia li')).toHaveLength(12);
      await pulsar($('app-ficha-ovitrampa .cerrar'));
      expect(el().querySelector('app-ficha-ovitrampa')).toBeNull();
    });
  });

  it('modo sala: agranda, avanza a mano con las flechas y se sale', async () => {
    await crear();
    await pulsar(boton('Modo sala'));
    expect(el().classList.contains('sala')).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await asentar();
    expect($('.periodo').textContent).toContain('Semana 47');
    await pulsar(boton('Siguiente lugar'));
    expect(el().querySelector('app-ficha-ovitrampa')).toBeTruthy();
    await pulsar(boton('Salir de sala'));
    expect(el().classList.contains('sala')).toBe(false);
  });

  it('usa las unidades elegidas en Ajustes en la ficha y en las distancias', async () => {
    localStorage.setItem('vt-panel-preferencias', JSON.stringify({ distancia: 'km', area: 'ha' }));
    await crear();
    await cambiar('#buscar', 'Centro (simulado)');
    await pulsar(boton('Buscar'));
    expect($('.ficha').textContent).toContain('200 ha');
    await pulsar($('#modo-cercanas'));
    await pulsar(boton('Usar el centro del mapa'));
    pedida('/geolab/ovitrampas/cercanas').flush({ datos: [{ id: 'ovi-01', barrio_id: 'barrio-01', distancia_m: 87.4, ubicacion: { type: 'Point', coordinates: [-79.956, -3.261] } }] });
    await asentar();
    expect($('.resultado').textContent).toContain('0,09 km');
    expect($('.distancia').textContent).toBe('0,09 km');
  });

  it('un zoom que termina después de salir del mapa no falla', async () => {
    await crear();
    const mapa = (vista.componentInstance as unknown as { dibujo(): { mapa: { fire(e: string): void } } }).dibujo().mapa;
    vista.destroy();
    expect(() => mapa.fire('zoomend')).not.toThrow();
    expect(() => mapa.fire('moveend')).not.toThrow();
  });
});
