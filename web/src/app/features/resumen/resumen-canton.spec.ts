import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Canton } from '../../core/canton';
import { Resumen } from './resumen';

const foco = (canton: string | undefined, ovitrampa_id: string, fecha: string, huevos: number) => ({
  type: 'Feature', id: `f-${fecha}-${ovitrampa_id}`, geometry: { type: 'Point', coordinates: [0, 0] },
  properties: { capa: 'focos', source: 'SIMULADO', ovitrampa_id, fecha, huevos, canton },
});
// Semanas 2026: 48 (29 nov - 5 dic), 49 (6-12 dic). Sin cantón: la geobase de Machala.
const FOCOS = [
  foco(undefined, 'm-1', '2026-12-08T13:00:00Z', 40),
  foco('Machala', 'm-2', '2026-12-09T13:00:00Z', 10),
  foco('Pasaje', 'p-1', '2026-12-01T13:00:00Z', 7),
  foco('Zaruma', 'z-1', '2026-12-02T13:00:00Z', 3),
];
const ZONAS = [
  { id: 'z-m', nombre: 'Centro', parroquia: 'Machala' },
  { id: 'z-p1', nombre: 'Pasaje Norte', parroquia: 'Pasaje' },
  { id: 'z-p2', nombre: 'Pasaje Sur', parroquia: 'Pasaje' },
  { id: 'z-z', nombre: 'Zaruma', parroquia: 'Zaruma' },
  { id: 'z-b', nombre: 'Balsas', parroquia: 'Balsas' },
];
const VISITADAS: Record<string, number> = { 'z-m': 6, 'z-p1': 4, 'z-p2': 3, 'z-z': 3, 'z-b': 0 };
const COBERTURA = {
  semana: '2026-49', calculado_con: 'redis', total: { activas: 30, visitadas: 16, porcentaje: 53.3 },
  zonas: ZONAS.map((z) => ({ zona_id: z.id, activas: 6, visitadas: VISITADAS[z.id], porcentaje: 0 })),
};
const BARRIOS = [
  { barrio_id: 'b1', nombre: 'Centro (simulado)', focos: 2 },
  { barrio_id: 'b2', nombre: 'Pasaje Norte (simulado)', focos: 1, canton: 'Pasaje' },
];

describe('Resumen por cantón', () => {
  let vista: ComponentFixture<Resumen>;
  let api: HttpTestingController;
  let pedidas: string[];
  const el = () => vista.nativeElement as HTMLElement;
  const texto = () => el().textContent!.replace(/\s+/g, ' ');
  const tarjetas = () => [...el().querySelectorAll('app-tarjeta-indicador')].map((t) => t.textContent!.replace(/\s+/g, ' '));
  const grafico = (titulo: string) =>
    [...el().querySelectorAll<HTMLElement>('.graficos app-tarjeta-grafico')].find((t) => t.querySelector('h2')!.textContent === titulo)!;

  const respuesta = (url: string): object | null => {
    if (url.includes('/geolab/geojson')) return { type: 'FeatureCollection', simulado: true, features: FOCOS };
    if (url.includes('/barrios/densidad')) return { simulado: true, datos: BARRIOS };
    if (url.includes('/api/zonas')) return ZONAS;
    if (url.includes('/trampas/cobertura')) return COBERTURA;
    if (url.includes('/api/notificaciones?')) return { items: [], total: 1 };
    return null;
  };
  const atender = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r));
      await vista.whenStable();
      for (const p of api.match(() => true)) {
        pedidas.push(p.request.urlWithParams);
        const cuerpo = respuesta(p.request.urlWithParams);
        if (cuerpo) p.flush(cuerpo);
        else p.flush({}, { status: 503, statusText: 'x' });
      }
    }
    await vista.whenStable();
  };
  const crear = async () => {
    pedidas = [];
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Resumen);
    vista.autoDetectChanges();
    await atender();
  };
  const elegir = async (id: string) => {
    pedidas = [];
    TestBed.inject(Canton).elegir(id);
    await atender();
  };
  const alertasPedidas = () => pedidas.filter((u) => u.includes('/api/notificaciones?'));

  afterEach(() => localStorage.clear());

  it('empieza en toda la provincia: cuenta todo y no filtra las alertas', async () => {
    await crear();
    expect(TestBed.inject(Canton).actual().id).toBe('el-oro');
    expect(el().querySelector('app-tarjeta-indicador .valor')!.textContent).toBe('2');
    expect(alertasPedidas().length).toBeGreaterThan(0);
    expect(alertasPedidas().some((u) => u.includes('zona_id'))).toBe(false);
  });

  it('al elegir un cantón filtra cifras, barrios y alertas, sin cambiar la semana', async () => {
    await crear();
    await elegir('pasaje');
    expect(texto()).toContain('Semana epidemiológica 49');
    // En la semana 49 Pasaje tiene lecturas pero ningún foco: cero es un dato
    expect(tarjetas()[0]).toContain('Sin focos esta semana');
    expect(tarjetas()[0]).toContain('7 ovitrampas leídas');
    expect(alertasPedidas().every((u) => decodeURIComponent(u).includes('zona_id=z-p1,z-p2'))).toBe(true);
    expect(alertasPedidas().length).toBeGreaterThanOrEqual(6);
    expect(grafico('Barrios con más focos').textContent).toContain('Pasaje Norte');
    expect(grafico('Barrios con más focos').textContent).not.toContain('Centro');
    expect(grafico('Focos y huevos por semana').textContent).toContain('S48');
  });

  it('un cantón sin lecturas esa semana dice «Sin lecturas», no cero', async () => {
    await crear();
    await elegir('balsas');
    expect(tarjetas()).toHaveLength(4);
    for (const t of tarjetas()) {
      expect(t).toContain('Sin lecturas');
      expect(t).not.toMatch(/\b0\b/);
    }
    expect(grafico('Focos y huevos por semana').textContent).toContain('Sin lecturas');
  });

  it('al volver a la provincia recupera los totales', async () => {
    await crear();
    await elegir('balsas');
    await elegir('el-oro');
    expect(el().querySelector('app-tarjeta-indicador .valor')!.textContent).toBe('2');
    expect(alertasPedidas().some((u) => u.includes('zona_id'))).toBe(false);
  });
});
