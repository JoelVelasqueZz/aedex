import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Canton } from '../../core/canton';
import { sinDatosEn } from '../../testing/pruebas';
import { Resumen } from './resumen';

const API = 'http://127.0.0.1:8080/api';
const foco = (ovitrampa_id: string, fecha: string, huevos: number) => ({
  type: 'Feature', id: `f-${fecha}-${ovitrampa_id}`, geometry: { type: 'Point', coordinates: [0, 0] },
  properties: { capa: 'focos', source: 'SIMULADO', ovitrampa_id, fecha, huevos },
});
// Semanas 2026: 47 (22-28 nov), 48 (29 nov - 5 dic), 49 (6-12 dic)
const FOCOS = [
  foco('ovi-1', '2026-11-24T13:00:00Z', 10),
  foco('ovi-1', '2026-12-01T13:00:00Z', 20),
  foco('ovi-2', '2026-12-02T13:00:00Z', 30),
  foco('ovi-1', '2026-12-08T13:00:00Z', 40),
  foco('ovi-1', '2026-12-09T13:00:00Z', 5),
  foco('ovi-3', '2026-12-12T13:00:00Z', 15),
];
const alerta = (ocurrida_en: string) => ({ ocurrida_en, severidad: 'ALTA' });

describe('Resumen', () => {
  let vista: ComponentFixture<Resumen>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = () => el().textContent!.replace(/\s+/g, ' ');
  const tarjetas = () => [...el().querySelectorAll('app-tarjeta-indicador')].map((t) => t.textContent!.replace(/\s+/g, ' '));
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  const focos = () => api.expectOne(`${API}/geolab/geojson?capas=focos`);
  const TOTALES: Record<string, number> = { CRITICA: 1, ALTA: 4, MEDIA: 2, BAJA: 7 };
  const graficos = () => {
    for (const p of api.match((r) => r.urlWithParams.startsWith(`${API}/notificaciones?`) && r.urlWithParams.endsWith('tamano=1'))) {
      p.flush({ items: [], total: TOTALES[new URL(p.request.urlWithParams).searchParams.get('severidad')!] });
    }
    for (const p of api.match((r) => r.url === `${API}/geolab/barrios/densidad`)) {
      p.flush({ simulado: true, datos: [{ barrio_id: 'b1', nombre: 'Centro (simulado)', focos: 5 }, { barrio_id: 'b2', nombre: 'Norte (simulado)', focos: 9 }] });
    }
  };
  const alertas = (items: object[] | null) => {
    for (const p of api.match((r) => r.urlWithParams.startsWith(`${API}/notificaciones?`) && r.urlWithParams.endsWith('tamano=100'))) {
      const alta = p.request.urlWithParams.includes('severidad=ALTA');
      expect(p.request.urlWithParams).toContain('tamano=100');
      if (items) p.flush({ items: alta ? items : [], total: alta ? items.length : 0 });
      else p.flush({}, { status: 503, statusText: 'x' });
    }
  };
  const crear = async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Resumen);
    vista.autoDetectChanges();
    await asentar();
  };
  /** Las tarjetas de la operación semanal tienen su propia prueba; aquí solo se atienden sus peticiones. */
  const operacion = () =>
    api
      .match((r) => /\/api\/(zonas|epi\/ranking|trampas\/cobertura|inspecciones\/participacion)/.test(r.urlWithParams))
      .forEach((p) => p.flush({}, { status: 503, statusText: 'x' }));
  const cargar = async (features: object[] = FOCOS, items: object[] | null = [alerta('2026-12-07T13:00:00Z')]) => {
    await crear();
    focos().flush({ type: 'FeatureCollection', simulado: true, features });
    alertas(items);
    graficos();
    await asentar();
  };

  afterEach(() => localStorage.clear());

  it('titula con la semana de la última fecha con datos y lo marca como SIMULADO una sola vez', async () => {
    await cargar();
    expect(texto()).toContain('Semana epidemiológica 49 · Último foco: 12/12/2026');
    expect(el().querySelector('app-encabezado-pagina app-etiqueta-simulado')).toBeTruthy();
    expect(texto()).toContain('Datos preliminares, sujetos a cambios');
    expect(el().querySelectorAll('app-etiqueta-simulado')).toHaveLength(1);
    expect(texto().match(/SIMULADO/g)).toHaveLength(1);
    expect(el().querySelectorAll('app-tarjeta-indicador .fuente')).toHaveLength(3);
  });

  it('compara con la semana anterior y con el promedio de las anteriores', async () => {
    await cargar();
    const [huevos, ovitrampas, alertasT] = tarjetas();
    // Los focos se dicen una vez, en el título; su promedio va en el gráfico
    expect(el().querySelector('h1')!.textContent!.replace(/\s/g, ' ')).toContain('3 focos en El Oro, 1 más que la anterior');
    const serie = el().querySelector('app-serie-semanal')!;
    expect(serie.textContent).toContain('Promedio de semanas anteriores: 1,5');
    expect(serie.querySelector('.valor')).toBeNull();
    expect(serie.querySelector('.media')).toBeTruthy();
    expect(huevos).toContain('Huevos60');
    expect(huevos).toContain('10 más que la semana anterior');
    expect(huevos).toContain('Promedio de semanas anteriores: 30');
    expect(ovitrampas).toContain('Cobertura de ovitrampas');
    expect(alertasT).toContain('1 más que la semana anterior');
    for (const t of tarjetas()) expect(t).toContain('Fuente:');
  });

  it('avisa de las alertas urgentes posteriores a la semana mostrada', async () => {
    await cargar(FOCOS, [alerta('2026-12-15T13:00:00Z'), alerta('2026-12-07T13:00:00Z')]);
    expect(texto()).toContain('Aquí se cuentan solo las de la semana 49. Hay 1 alerta urgente posterior; el contador de la barra cuenta las de los últimos 7 días.');
    const aviso = el().querySelector('.informativo')!;
    expect(aviso.querySelector('app-icono svg')).toBeTruthy();
    expect(aviso.classList).not.toContain('medio');
  });

  const nota = () => el().querySelector('app-tarjeta-grafico .nota-grafico');

  it('explica las semanas en cero bajo la serie, fuera del dibujo', async () => {
    await cargar();
    expect(nota()!.textContent).toBe('No hay focos registrados antes de la semana 47.');
    expect(nota()!.closest('[role=img]')).toBeNull();
  });

  it('no pone la nota si hay focos anteriores a las 12 semanas', async () => {
    await cargar([...FOCOS, foco('ovi-1', '2026-06-10T13:00:00Z', 3)]);
    expect(nota()).toBeNull();
  });

  it('mientras carga muestra esqueletos', async () => {
    await crear();
    expect(el().querySelectorAll('app-tarjeta-indicador app-esqueleto')).toHaveLength(3);
    expect(el().querySelectorAll('.graficos app-tarjeta-grafico app-esqueleto')).toHaveLength(3);
    focos();
    alertas([]);
  });

  it('cada fuente falla y se reintenta por separado', async () => {
    await cargar(FOCOS, null);
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(1);
    el().querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    alertas([alerta('2026-12-07T13:00:00Z')]);
    graficos();
    await asentar();
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(0);
    operacion();
    api.verify();
  });

  it('si fallan los focos, la tarjeta de huevos y el gráfico ofrecen reintentar', async () => {
    await crear();
    focos().flush({}, { status: 503, statusText: 'x' });
    alertas([]);
    await asentar();
    expect(el().querySelectorAll('app-tarjeta-indicador [role=alert]')).toHaveLength(1);
    // La serie semanal sale de los mismos focos
    expect(el().querySelectorAll('app-tarjeta-grafico [role=alert]')).toHaveLength(1);
    el().querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    focos().flush({ features: FOCOS });
    await asentar();
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(0);
  });

  it('si falla todo hay un solo error con «Reintentar», que vuelve a pedirlo todo', async () => {
    await crear();
    const caer = async () => {
      for (let i = 0; i < 3; i++) {
        api.match(() => true).forEach((p) => p.flush({}, { status: 503, statusText: 'x' }));
        await asentar();
      }
    };
    await caer();
    const visibles = () => [...el().querySelectorAll('[role=alert]')].filter((a) => !a.closest('[hidden]'));
    expect(visibles()).toHaveLength(1);
    expect(visibles()[0].textContent).toContain('Revisa tu conexión');
    expect(el().querySelector('.graficos, app-silueta')).toBeNull();
    visibles()[0].querySelector('button')!.click();
    await asentar();
    focos().flush({ features: FOCOS });
    alertas([]);
    graficos();
    operacion();
    await asentar();
    expect(tarjetas()).toHaveLength(3);
    expect(el().querySelector('app-operacion-semanal')!.hasAttribute('hidden')).toBe(false);
  });

  it('sin focos dice que no hay datos', async () => {
    await cargar([]);
    expect(texto()).toContain('Sin datos en este periodo');
    expect(texto()).not.toContain('Último foco');
  });

  it('un cantón sin datos lo dice en lugar de las tarjetas', async () => {
    const restaurar = sinDatosEn('atahualpa');
    try {
      await cargar();
      TestBed.inject(Canton).elegir('atahualpa');
      await asentar();
      expect(texto()).toContain('Atahualpa: sin datos todavía');
      expect(tarjetas()).toHaveLength(0);
    } finally {
      restaurar();
    }
  });

  it('un cantón sin focos lo dice en el título y conserva las tarjetas', async () => {
    await cargar();
    TestBed.inject(Canton).elegir('atahualpa');
    await asentar();
    expect(texto()).toContain('Atahualpa: sin focos registrados en la semana 49');
    expect(tarjetas()).toHaveLength(3);
  });

  const tarjetasGrafico = () => [...el().querySelectorAll<HTMLElement>('.graficos app-tarjeta-grafico')];

  it('tres gráficos con título, fuente, descripción y SVG', async () => {
    await cargar();
    const [serie, severidad, barrios] = tarjetasGrafico();
    expect(tarjetasGrafico().map((t) => t.querySelector('h2')!.textContent)).toEqual(['Focos y huevos por semana', 'Alertas por severidad', 'Barrios con más focos']);
    for (const t of tarjetasGrafico()) {
      expect(t.querySelector('h2')!.classList).toContain('sobretitulo');
      expect(t.querySelector('.fuente')!.textContent).toMatch(/Fuente: \S+/);
      const dibujo = t.querySelector('[role=img]')!;
      expect(t.querySelector(`#${dibujo.getAttribute('aria-describedby')}`)!.textContent!.length).toBeGreaterThan(20);
      expect(dibujo.querySelector('svg')).toBeTruthy();
    }
    expect(serie.querySelectorAll('app-serie-semanal')).toHaveLength(2);
    expect(serie.textContent).toContain('S49');
    expect(serie.textContent).not.toMatch(/\b1 focos\b/);
    expect(severidad.textContent).toContain('14 alertas en total');
    expect(severidad.querySelectorAll('app-chip-severidad')).toHaveLength(4);
    expect(barrios.textContent!.indexOf('Norte')).toBeLessThan(barrios.textContent!.indexOf('Centro'));
  });

  it('a media semana no presume de una bajada: dice cuánto va y con cuánto cerró la anterior', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T20:00:00Z') });
    try {
      await cargar(FOCOS.slice(0, 4).map((f) => ({ ...f, properties: { ...f.properties, canton: 'Pasaje' } })));
      const titulo = el().querySelector('h1')!.textContent!.replace(/\s/g, ' ');
      expect(titulo).toContain('1 foco en El Oro hasta hoy');
      expect(titulo).not.toContain('menos');
      expect(texto()).toContain('Semana en curso, 6 al 12 de diciembre');
      expect(el().querySelector('.donde')!.textContent).toContain('La semana anterior cerró con 2');
      expect(tarjetas()[0]).toContain('Hasta hoy; la semana anterior cerró con 50');
      expect(texto()).not.toMatch(/(más|menos) que la (semana )?anterior/);
      expect(el().querySelectorAll('.parcial')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('primero lo que pasa y dónde ir; el detalle está plegado y se abre al pedirlo', async () => {
    await cargar(FOCOS.map((f) => ({ ...f, properties: { ...f.properties, canton: 'Pasaje' } })));
    expect(el().querySelector('h1')!.textContent!.replace(/\s/g, ' ')).toContain('3 focos en El Oro, 1 más que la anterior');
    expect(el().querySelector('.donde')!.textContent).toContain('Pasaje es donde más huevos se encontraron: 3 focos y 60 huevos');
    const boton = el().querySelector<HTMLAnchorElement>('.acciones a')!;
    expect(boton.textContent).toContain('Ver Pasaje en el mapa');
    expect(boton.getAttribute('href')).toBe('/mapa?semana=2026-12-06'); // la misma semana que se acaba de leer
    const severidad = tarjetasGrafico()[1];
    const plegar = severidad.querySelector<HTMLButtonElement>('.plegar')!;
    expect(severidad.querySelector<HTMLElement>('.cuerpo')!.hidden).toBe(true);
    expect(severidad.querySelector('.resumen')!.textContent).toContain('14 en total');
    plegar.click();
    await asentar();
    expect(plegar.getAttribute('aria-expanded')).toBe('true');
    expect(severidad.querySelector<HTMLElement>('.cuerpo')!.hidden).toBe(false);
  });

  it('si hay más ovitrampas con huevos que focos dice por qué y dónde; si coinciden, no añade nada', async () => {
    const zona = (parroquia: string, leidas: number, positivas: number) => ({
      zona_id: parroquia, nombre: parroquia, parroquia, ovitrampas_leidas: leidas, ovitrampas_positivas: positivas, indice_positividad: 50, huevos: 9,
    });
    const con = async (positivas: number) => {
      await crear();
      focos().flush({ type: 'FeatureCollection', simulado: true, features: FOCOS }); // 3 focos en Machala en la semana 49
      alertas([]);
      graficos();
      await asentar();
      for (const p of api.match((r) => r.urlWithParams.includes('/epi/ranking'))) {
        p.flush({ semana: '2026-49', zonas: [zona('Machala', 20, positivas), zona('Pasaje', 8, 0)] });
      }
      operacion();
      await asentar();
      return el().querySelector('.de-mas')?.textContent;
    };
    expect((await con(4))!.replace(/\s+/g, ' ')).toContain('aparecen 4: se suma 1 ovitrampa registrada por el equipo en Machala.');
    TestBed.resetTestingModule();
    expect(await con(3)).toBeUndefined();
  });

  it('cada gráfico se puede ver como tabla', async () => {
    await cargar();
    for (const t of tarjetasGrafico()) {
      expect(t.querySelector('table')).toBeNull();
      t.querySelector<HTMLButtonElement>('.alternar')!.click();
    }
    await asentar();
    const [serie, severidad, barrios] = tarjetasGrafico();
    expect(serie.querySelectorAll('tbody tr')).toHaveLength(12);
    expect(severidad.querySelectorAll('tbody tr')).toHaveLength(4);
    expect(barrios.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(serie.querySelector('.alternar')!.textContent!.trim()).toBe('Ver como gráfico');
    expect(serie.querySelector<HTMLElement>('[role=img]')!.hidden).toBe(true);
  });
});
