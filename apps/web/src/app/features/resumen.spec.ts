import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Canton } from '../core/canton';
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
  const alertas = (items: object[] | null) => {
    for (const p of api.match((r) => r.urlWithParams.startsWith(`${API}/notificaciones?`))) {
      const alta = p.request.urlWithParams.includes('severidad=ALTA');
      expect(p.request.urlWithParams).toContain('tamano=100');
      if (items) p.flush({ items: alta ? items : [], total: alta ? items.length : 0 });
      else p.flush({}, { status: 503, statusText: 'x' });
    }
  };
  const crear = async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Resumen);
    vista.autoDetectChanges();
    await asentar();
  };
  const cargar = async (features: object[] = FOCOS, items: object[] | null = [alerta('2026-12-07T13:00:00Z')]) => {
    await crear();
    focos().flush({ type: 'FeatureCollection', simulado: true, features });
    alertas(items);
    await asentar();
  };

  afterEach(() => localStorage.clear());

  it('titula con la semana de la última fecha con datos y marca todo como SIMULADO', async () => {
    await cargar();
    expect(texto()).toContain('Semana epidemiológica 49 · Actualizado: 12/12/2026');
    expect(el().querySelector('app-encabezado-pagina app-etiqueta-simulado')).toBeTruthy();
    expect(texto()).toContain('Datos preliminares, sujetos a cambios');
    expect(el().querySelectorAll('app-etiqueta-simulado')).toHaveLength(1);
    for (const fuente of el().querySelectorAll('app-tarjeta-indicador .fuente')) expect(fuente.textContent).toContain('· SIMULADO');
    expect(el().querySelectorAll('app-tarjeta-indicador .fuente')).toHaveLength(4);
  });

  it('compara con la semana anterior y con el promedio de las anteriores', async () => {
    await cargar();
    const [focosT, huevos, ovitrampas, alertasT] = tarjetas();
    expect(focosT).toContain('Focos');
    expect(el().querySelector('app-tarjeta-indicador .valor')!.textContent).toBe('3');
    expect(focosT).toContain('1 más que la semana anterior');
    expect(focosT).toContain('Promedio de semanas anteriores: 1,5');
    expect(huevos).toContain('Huevos60');
    expect(huevos).toContain('10 más que la semana anterior');
    expect(huevos).toContain('Promedio de semanas anteriores: 30');
    expect(ovitrampas).toContain('Igual que la semana anterior');
    expect(alertasT).toContain('1 más que la semana anterior');
    for (const t of tarjetas()) expect(t).toContain('Fuente:');
  });

  it('avisa de las alertas urgentes posteriores a la semana mostrada', async () => {
    await cargar(FOCOS, [alerta('2026-12-15T13:00:00Z'), alerta('2026-12-07T13:00:00Z')]);
    expect(texto()).toContain('Hay 1 alerta urgente posterior a esta semana');
  });

  it('mientras carga muestra esqueletos', async () => {
    await crear();
    expect(el().querySelectorAll('app-esqueleto')).toHaveLength(4);
    focos();
    alertas([]);
  });

  it('cada fuente falla y se reintenta por separado', async () => {
    await cargar(FOCOS, null);
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(1);
    el().querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    alertas([alerta('2026-12-07T13:00:00Z')]);
    await asentar();
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(0);
    api.verify();
  });

  it('si fallan los focos, las tres tarjetas de la geobase ofrecen reintentar', async () => {
    await crear();
    focos().flush({}, { status: 503, statusText: 'x' });
    alertas([]);
    await asentar();
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(3);
    el().querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    focos().flush({ features: FOCOS });
    await asentar();
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(0);
  });

  it('sin focos dice que no hay datos', async () => {
    await cargar([]);
    expect(texto()).toContain('Sin datos en este periodo');
    expect(texto()).not.toContain('Actualizado');
  });

  it('un cantón sin datos lo dice en lugar de las tarjetas', async () => {
    await cargar();
    TestBed.inject(Canton).elegir('pasaje');
    await asentar();
    expect(texto()).toContain('Pasaje: sin datos todavía');
    expect(tarjetas()).toHaveLength(0);
  });
});
