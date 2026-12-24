import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Canton } from '../../core/canton';
import { Mapa } from './mapa';

const poligono = (lng: number, lat: number) => ({
  type: 'Polygon',
  coordinates: [[[lng, lat], [lng + 0.004, lat], [lng + 0.004, lat + 0.004], [lng, lat + 0.004], [lng, lat]]],
});
const barrio = (id: string, nombre: string, canton: string | undefined, lng: number, lat: number) => ({
  type: 'Feature', id, geometry: poligono(lng, lat), properties: { capa: 'barrios', source: 'SIMULADO', nombre, canton },
});
const punto = (capa: 'focos' | 'ovitrampas', id: string, canton: string | undefined, lng: number, lat: number) => ({
  type: 'Feature', id, geometry: { type: 'Point', coordinates: [lng, lat] },
  properties: { capa, source: 'SIMULADO', canton, huevos: 30, focos: 1, fecha: '2026-12-08T13:00:00Z' },
});
const leida = (lecturas: number, p: ReturnType<typeof punto>) => ({ ...p, properties: { ...p.properties, lecturas } });
const delTrampa = (ovitrampa_id: string, p: ReturnType<typeof punto>) => ({ ...p, properties: { ...p.properties, ovitrampa_id } });
const GEOBASE = {
  type: 'FeatureCollection', simulado: true, aviso: 'Datos simulados con fines académicos.',
  features: [
    barrio('barrio-01', 'Centro (simulado)', undefined, -79.962, -3.262),
    barrio('barrio-p', 'Pasaje Norte (simulado)', 'Pasaje', -79.812, -3.33),
    barrio('barrio-b', 'Balsas (simulado)', 'Balsas', -79.825, -3.763),
    punto('ovitrampas', 'M-01', undefined, -79.96, -3.26),
    punto('ovitrampas', 'P-01', 'Pasaje', -79.81, -3.328),
    leida(0, punto('ovitrampas', 'B-01', 'Balsas', -79.823, -3.761)),
    leida(4, punto('ovitrampas', 'Z-01', 'Zaruma', -79.61, -3.693)),
    delTrampa('M-01', punto('focos', 'foco-m', undefined, -79.96, -3.26)),
    delTrampa('P-01', punto('focos', 'foco-p', 'Pasaje', -79.81, -3.328)),
  ],
};
const fila = (barrio_id: string, nombre: string, canton?: string) => ({
  barrio_id, nombre, canton, area_km2: 1, focos: 1, huevos: 30, viviendas: 0, ovitrampas: 1,
  ovitrampas_con_focos: 1, focos_por_km2: 1, huevos_por_km2: 30,
});
const DENSIDAD = [
  fila('barrio-01', 'Centro (simulado)'),
  fila('barrio-p', 'Pasaje Norte (simulado)', 'Pasaje'),
  fila('barrio-b', 'Balsas (simulado)', 'Balsas'),
];

describe('Mapa por cantón', () => {
  let vista: ComponentFixture<Mapa>;
  let api: HttpTestingController;
  let pedidas: string[];
  const el = () => vista.nativeElement as HTMLElement;
  const todos = (s: string) => [...el().querySelectorAll<HTMLElement>(s)];
  const texto = () => el().textContent!.replace(/\s+/g, ' ');
  const sugerencias = () => todos('#sugerencias option').map((o) => (o as HTMLOptionElement).value);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T15:00:00Z') });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
    await new Promise((r) => setTimeout(r));
  };
  const atender = async () => {
    await asentar();
    for (const p of api.match(() => true)) {
      const url = p.request.urlWithParams;
      pedidas.push(url);
      if (url.includes('/geojson')) p.flush(GEOBASE);
      else if (url.includes('/densidad')) p.flush({ datos: DENSIDAD });
      else if (url.includes('/intervencion')) p.flush({ datos: { viviendas_unicas: 0, en_mas_de_un_radio: 0 } });
      else p.flush({ media: 20, alta: 50 });
    }
    await asentar();
    // Las lecturas se piden al llegar la geobase
    for (const p of api.match((r) => r.url.includes('/objetos'))) p.flush(['M-01', 'P-01', 'B-01', 'Z-01'].map((nombre) => ({ id: nombre, nombre })));
    for (const p of api.match((r) => r.url.endsWith('/zonas'))) p.flush([]);
    for (const p of api.match((r) => r.url.includes('/inspecciones'))) {
      const leidas = ['M-01', 'P-01', 'Z-01'].map((id) => ({ objeto_id: id, timestamp: '2026-12-08T13:00:00Z', formulario: { huevos: id === 'Z-01' ? 0 : 30 } }));
      p.flush(leidas, { headers: { 'X-Total-Count': '3' } });
    }
    await asentar();
  };
  const crear = async () => {
    pedidas = [];
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Mapa);
    vista.autoDetectChanges();
    await atender();
  };
  const elegir = async (id: string) => {
    TestBed.inject(Canton).elegir(id);
    await asentar();
    await asentar();
  };
  const pulsar = async (selector: string) => {
    el().querySelector<HTMLElement>(selector)!.click();
    await asentar();
  };
  const mapa = () => (vista.componentInstance as any).dibujo().mapa;

  it('toda la provincia dibuja todos los cantones', async () => {
    await crear();
    expect(todos('path.barrio')).toHaveLength(0);
    expect(todos('.punto-focos')).toHaveLength(2);
    expect(sugerencias()).toContain('P-01');
  });

  it('un cantón deja solo lo suyo y lo encuadra', async () => {
    await crear();
    await elegir('pasaje');
    expect(todos('path.barrio')).toHaveLength(0);
    expect(todos('.punto-focos')).toHaveLength(1);
    expect(sugerencias()).toEqual(['Pasaje Norte', 'P-01']);
    expect(mapa().getCenter().lat).toBeCloseTo(-3.328, 2);
    // Las intervenciones se piden 600 ms después: en un equipo lento ya están pedidas al llegar aquí
    api.match((r) => r.url.endsWith('/geolab/intervenciones')).forEach((p) => p.flush({ datos: [] }));
    api.verify();
  });

  it('elegir un cantón no borra las lecturas de los demás en el relieve', async () => {
    await crear();
    const partes = () => (vista.componentInstance as any).partes();
    const antes = partes();
    expect(antes.get('Machala')).toEqual({ leidas: 1, conHuevos: 1 });
    expect(antes.get('Zaruma')).toEqual({ leidas: 1, conHuevos: 0 });
    await elegir('pasaje');
    expect([...partes()]).toEqual([...antes]);
  });

  it('dice que el cantón no tiene capa de viviendas y filtra la intervención', async () => {
    await crear();
    await elegir('pasaje');
    await pulsar('#capa-viviendas');
    expect(texto()).toContain('Pasaje no tiene capa de viviendas');
    pedidas = [];
    await pulsar('#modo-radio');
    await atender();
    expect(pedidas.some((u) => u.includes('/intervencion') && u.includes('canton=Pasaje'))).toBe(true);
  });

  it('con ovitrampas y ningún foco dice «sin lecturas»', async () => {
    await crear();
    await elegir('balsas');
    expect(texto()).toContain('Balsas: sin lecturas');
    expect(todos('path.barrio')).toHaveLength(0);
  });

  it('con lecturas y ningún huevo dice «sin focos», no que falten lecturas', async () => {
    await crear();
    await elegir('zaruma');
    expect(texto()).toContain('Zaruma: sin focos');
    expect(texto()).not.toContain('sin lecturas');
  });
});
