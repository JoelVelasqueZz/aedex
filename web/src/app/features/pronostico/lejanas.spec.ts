import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Pronostico } from './pronostico';
import { proximas, vigencia } from './vista/respuesta';

// Cifras SIMULADAS: último dato confirmado la semana 45 de 2026 y estimación hasta la 3 de 2027
const BASE = 'http://127.0.0.1:8080/api';
const semana = (fechaInicio: string, n: number) => ({ anio: fechaInicio < '2027-01-03' ? 2026 : 2027, semana: n, fechaInicio });
const previsto = (fechaInicio: string, n: number, horizonte: number, casos: number) => ({
  ...semana(fechaInicio, n), horizonte, casos, inferior: casos - 40, superior: casos + 60, nivelRiesgo: 'ALTO', canal: 'ENCIMA', tasaPor100000: 8,
});
const PRONOSTICO = [
  previsto('2026-12-13', 50, 5, 100), previsto('2026-12-20', 51, 6, 110), previsto('2026-12-27', 52, 7, 120),
  previsto('2027-01-03', 1, 8, 130), previsto('2027-01-10', 2, 9, 140), previsto('2027-01-17', 3, 10, 150),
];
const RESPUESTA = {
  provincia: 'EL_ORO', nombre: 'El Oro', disponible: true, motivo: null, datosHasta: semana('2026-12-06', 49), aviso: '', cortesRiesgo: [2, 7, 20],
  observado: [{ ...semana('2026-11-08', 45), casos: 66, preliminar: false }, { ...semana('2026-12-06', 49), casos: 106, preliminar: true }],
  estimaciones: [previsto('2026-11-15', 46, 1, 70)], pronostico: PRONOSTICO,
  ultimaSemanaConfirmada: semana('2026-11-08', 45), nivelRiesgo: 'ALTO', tendencia: 'SUBE',
  referenciaTendencia: { semanas: [], casosPromedio: 41 }, fuentes: [],
};

describe('Pronóstico lejos del último dato', () => {
  const abrir = async (hoy: string) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${hoy}T12:00:00-05:00`) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const vista = TestBed.createComponent(Pronostico);
    const api = TestBed.inject(HttpTestingController);
    api.expectOne(`${BASE}/ml/pronostico?provincia=EL_ORO&semanas=16`).flush(RESPUESTA);
    await new Promise((r) => setTimeout(r));
    api.expectOne(`${BASE}/datos/series?provincia=EL_ORO&desde=2026-45`).flush({ clima: [] });
    api.expectOne(`${BASE}/datos/enos`).flush([]);
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
    const el = vista.nativeElement as HTMLElement;
    return { el, texto: () => el.textContent!.replace(/\s+/g, ' ') };
  };

  afterEach(() => vi.useRealTimers());

  it.each([
    ['2027-01-04', 3, 'De 41 a 140 casos por semana, entre las últimas 4 confirmadas y las 3 estimadas.'],
    ['2027-01-11', 2, 'De 41 a 145 casos por semana, entre las últimas 4 confirmadas y las 2 estimadas.'],
    ['2027-01-20', 1, 'De 41 a 150 casos por semana, entre las últimas 4 confirmadas y la única estimada que queda.'],
  ])('el %s resume solo las %i semanas que quedan', async (hoy, quedan, frase) => {
    const v = vigencia(PRONOSTICO as never, new Date(`${hoy}T12:00:00-05:00`))!;
    expect(proximas(v)).toHaveLength(quedan);
    const { texto } = await abrir(hoy);
    expect(texto()).toContain(frase);
    expect(texto()).toContain('Menos segura:');
  });

  it('dice cuándo es la última semana y muestra el margen', async () => {
    const { el, texto } = await abrir('2027-01-20');
    expect(el.querySelector('.dicho')!.textContent!.replace(/\s+/g, ' ')).toContain('Pueden ser desde 110 hasta 210.');
    expect(texto()).toContain('Es la última semana del pronóstico: después del 23 de enero hará falta uno nuevo.');
    expect(texto()).toContain('está a 10 semanas del último dato confirmado');
  });

  it('las lejanas se distinguen en el gráfico y en la tabla, no solo por el color', async () => {
    const { el, texto } = await abrir('2027-01-11');
    expect(el.querySelector('app-linea-tiempo .leyenda')!.textContent).toContain('Menos seguro: lejos del último dato');
    expect(el.querySelector('app-linea-tiempo .marco')!.textContent).toContain('menos seguro');
    expect(el.querySelector('app-linea-tiempo path.banda.lejana')).not.toBeNull();
    expect(el.querySelector<SVGPathElement>('app-linea-tiempo path.rayado')!.style.fill).toContain('menos-seguro');
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Ver como tabla')!.click();
    await new Promise((r) => setTimeout(r));
    const filas = [...el.querySelectorAll('app-tabla-semanas tbody tr')].map((f) => f.textContent!.replace(/\s+/g, ' ').trim());
    const fila = (n: number) => filas.find((f) => f.startsWith(`${n} `))!;
    for (const n of [1, 2, 3]) expect(fila(n)).toContain('Estimado, menos seguro');
    expect(fila(3)).toContain('110 a 210');
    for (const n of [50, 52]) expect(fila(n)).not.toContain('menos seguro');
  });
});
