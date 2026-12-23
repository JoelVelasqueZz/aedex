import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Canton } from '../../core/canton';
import { Resumen } from './resumen';

const foco = (canton: string, ovitrampa_id: string, fecha: string) => ({
  type: 'Feature', id: `f-${ovitrampa_id}-${fecha}`, geometry: { type: 'Point', coordinates: [0, 0] },
  properties: { capa: 'focos', source: 'SIMULADO', ovitrampa_id, fecha, huevos: 12, canton },
});
// Semanas 2026: 48 (29 nov - 5 dic), 49 (6-12 dic)
const FOCOS = [foco('Machala', 'm-1', '2026-12-08T13:00:00Z'), foco('Pasaje', 'p-1', '2026-12-01T13:00:00Z')];
const ZONAS = [
  { id: 'z-m', nombre: 'Centro', parroquia: 'Machala' },
  { id: 'z-p', nombre: 'Pasaje Norte', parroquia: 'Pasaje' },
  { id: 'z-z', nombre: 'Zaruma', parroquia: 'Zaruma' },
];
/** Activas y visitadas por zona. */
const cobertura = (zonas: [string, number, number][]) => {
  const cifras = (activas: number, visitadas: number) => ({ activas, visitadas, porcentaje: Math.round((visitadas / activas) * 1000) / 10 });
  return {
    semana: '2026-49', calculado_con: 'redis',
    total: cifras(zonas.reduce((s, z) => s + z[1], 0), zonas.reduce((s, z) => s + z[2], 0)),
    zonas: zonas.map(([zona_id, activas, visitadas]) => ({ zona_id, ...cifras(activas, visitadas) })),
  };
};
const ACTUAL = cobertura([['z-m', 18, 9], ['z-p', 8, 7], ['z-z', 4, 3]]);
const ANTERIOR = cobertura([['z-m', 18, 18], ['z-p', 8, 2], ['z-z', 4, 1]]);

describe('Resumen: semana sin focos y cobertura', () => {
  let vista: ComponentFixture<Resumen>;
  let api: HttpTestingController;
  let semanaActual: string;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = () => el().textContent!.replace(/\s+/g, ' ');
  const tarjetas = () => [...el().querySelectorAll('app-tarjeta-indicador')].map((t) => t.textContent!.replace(/\s+/g, ' '));
  const graficos = () => [...el().querySelectorAll('.graficos app-tarjeta-grafico')].map((t) => t.textContent!.replace(/\s+/g, ' '));
  const selector = () => el().querySelector<HTMLSelectElement>('select[aria-label="Semana de la cobertura"]')!;

  const respuesta = (url: string, alertas: number): object | null => {
    if (url.includes('/geolab/geojson')) return { type: 'FeatureCollection', simulado: true, features: FOCOS };
    if (url.includes('/barrios/densidad')) return { simulado: true, datos: barrios };
    if (url.includes('/api/zonas')) return ZONAS;
    if (url.includes('/trampas/cobertura')) {
      const semana = url.split('semana=')[1];
      semanaActual ??= semana;
      // La geobase termina en la 49; el selector empieza en la semana de hoy
      return semana === semanaActual || semana === '2026-49' ? ACTUAL : ANTERIOR;
    }
    if (url.includes('/api/notificaciones?')) return { items: [], total: alertas };
    return null;
  };
  let totalAlertas = 0;
  let barrios: object[] = [];
  const atender = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r));
      await vista.whenStable();
      for (const p of api.match(() => true)) {
        const cuerpo = respuesta(p.request.urlWithParams, totalAlertas);
        if (cuerpo) p.flush(cuerpo);
        else p.flush({}, { status: 503, statusText: 'x' });
      }
    }
    await vista.whenStable();
  };
  const crear = async (canton?: string) => {
    semanaActual = undefined as unknown as string;
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Resumen);
    vista.autoDetectChanges();
    await atender();
    if (canton) {
      TestBed.inject(Canton).elegir(canton);
      await atender();
    }
  };

  afterEach(() => {
    totalAlertas = 0;
    barrios = [];
    localStorage.clear();
  });

  it('un cantón con lecturas y sin focos lo dice en tarjetas y gráficos, con las ovitrampas leídas', async () => {
    await crear('zaruma');
    // Los focos ya no tienen tarjeta: lo dice el título
    expect(el().querySelector('h1')!.textContent).toMatch(/sin focos|ningún foco/i);
    const [huevos] = tarjetas();
    expect(huevos).toContain('Sin focos esta semana');
    expect(huevos).toContain('3 ovitrampas leídas');
    expect(graficos()).toHaveLength(3);
    for (const g of graficos()) {
      expect(g).toContain('Sin focos esta semana');
      expect(g).toContain('3 ovitrampas leídas');
    }
    // La leyenda del mapa explica qué color es «Sin datos»; fuera de ella nadie debe decirlo
    expect(el().querySelector('figcaption')!.textContent).toContain('Sin datos');
    el().querySelector('figcaption')!.remove();
    expect(texto()).not.toMatch(/Sin datos|No hay nada que graficar|Sin semana anterior para comparar|Sin lecturas/);
  });

  it('con focos en semanas anteriores deja la serie y anota que esta semana no hay', async () => {
    totalAlertas = 1;
    await crear('pasaje');
    const [serie] = graficos();
    expect(el().querySelector('app-serie-semanal')).toBeTruthy();
    expect(serie).toContain('Sin focos esta semana: 7 ovitrampas leídas, ninguna con huevos.');
  });

  it('cambia «Ovitrampas con focos» por la cobertura de la provincia', async () => {
    await crear();
    expect(tarjetas()).toHaveLength(3);
    expect(texto()).not.toContain('Ovitrampas con focos');
    const tarjeta = tarjetas()[1];
    expect(tarjeta).toContain('Cobertura de ovitrampas');
    expect(tarjeta).toContain('19 de 30');
    expect(tarjeta).toContain('63,3 % visitadas');
    expect(tarjeta).toContain('Fuente: ovitrampas activas y sus inspecciones');
    expect(tarjeta).not.toContain('Sin semana anterior para comparar');
  });

  for (const [cuantos, frase] of [[1, 'Se muestra 1 barrio con focos.'], [2, 'Se muestran 2 barrios con focos.']] as const) {
    it(`cuenta los barrios con focos en singular o plural: ${cuantos}`, async () => {
      barrios = Array.from({ length: cuantos }, (_, i) => ({ barrio_id: `b${i}`, nombre: `Barrio ${i}`, focos: 2 }));
      await crear();
      expect(texto()).toContain(frase);
    });
  }

  it('la cobertura respeta el cantón y el selector de semana', async () => {
    await crear('pasaje');
    expect(tarjetas()[1]).toContain('7 de 8');
    expect(tarjetas()[1]).toContain('87,5 % visitadas');
    selector().value = selector().options[1].value;
    selector().dispatchEvent(new Event('change'));
    await atender();
    expect(tarjetas()[1]).toContain('2 de 8');
    expect(tarjetas()[1]).toContain(`en la semana ${Number(selector().value.slice(5))}`);
  });
});
