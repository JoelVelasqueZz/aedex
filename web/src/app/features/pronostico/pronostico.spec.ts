import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Simulado } from '../../core/simulado';
import { Pronostico } from './pronostico';
import { columnas, numeroSemana } from './vista/linea';

// Cifras SIMULADAS para las pruebas
const semana = (fechaInicio: string, n: number) => ({ anio: 2026, semana: n, fechaInicio });
const previsto = (fechaInicio: string, n: number, horizonte: number) => ({
  ...semana(fechaInicio, n), horizonte, casos: 50, inferior: 20, superior: 90, nivelRiesgo: 'ALTO', canal: 'ENCIMA', tasaPor100000: 8,
});
const respuesta = (extra: object = {}) => ({
  provincia: 'EL_ORO', nombre: 'El Oro', disponible: true, motivo: null, datosHasta: semana('2026-11-29', 48), aviso: '', cortesRiesgo: [2, 7, 20],
  observado: [
    { ...semana('2026-11-01', 44), casos: 45, preliminar: false },
    { ...semana('2026-11-29', 48), casos: 88, preliminar: true },
  ],
  estimaciones: [previsto('2026-11-08', 45, 1)], pronostico: [previsto('2026-12-06', 49, 5)],
  ultimaSemanaConfirmada: semana('2026-11-01', 44), nivelRiesgo: 'ALTO', tendencia: 'SUBE',
  referenciaTendencia: { semanas: [], casosPromedio: 41 }, fuentes: [], ...extra,
});
const BASE = 'http://127.0.0.1:8080/api';

describe('Pronóstico', () => {
  const abrir = async (p: object) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const vista = TestBed.createComponent(Pronostico);
    const api = TestBed.inject(HttpTestingController);
    api.expectOne(`${BASE}/ml/pronostico?provincia=EL_ORO&semanas=4`).flush(p);
    await new Promise((r) => setTimeout(r));
    api.expectOne(`${BASE}/datos/series?provincia=EL_ORO&desde=2026-44`).flush({ clima: [{ fechaInicio: '2026-11-01T00:00:00Z', lluviaMm: 12 }] });
    api.expectOne(`${BASE}/datos/enos`).flush([{ anio: 2026, mes: 11, oni: 2.7 }]);
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
    return vista.nativeElement as HTMLElement;
  };

  it('muestra riesgo, tendencia, la nota de la última semana confirmada y el marcador preliminar', async () => {
    const el = await abrir(respuesta());
    expect(el.textContent).toContain('Riesgo: Alto');
    expect(el.textContent).toContain('Sube');
    expect(el.textContent).toContain('El pronóstico parte de la SE 44, última semana confirmada');
    expect(el.textContent).toContain('No es un diagnóstico clínico');
    expect(el.querySelectorAll('app-linea-tiempo .marco circle.hueco').length).toBe(1);
    expect(el.querySelectorAll('app-linea-tiempo .marco circle.lleno').length).toBe(1);
  });

  it('sin datos suficientes lo dice y no muestra pronóstico', async () => {
    const el = await abrir(respuesta({ disponible: false, motivo: 'Hueco de 12 semanas en el último año', pronostico: [], estimaciones: [] }));
    expect(el.textContent).toContain('Datos insuficientes: Hueco de 12 semanas en el último año');
    expect(el.querySelector('app-chip-riesgo')).toBeNull();
  });

  it.each([true, false])('con el interruptor en %s, los datos reales no llevan etiqueta y muestran la fuente', async (mostrar) => {
    const el = await abrir(respuesta());
    TestBed.inject(Simulado).usar(mostrar);
    await new Promise((r) => setTimeout(r));
    expect(el.textContent).not.toContain('SIMULADO');
    expect(el.textContent).toContain('Fuente: MSP');
  });

  it('alinea las columnas semana a semana, sin saltos', () => {
    const c = columnas({ ...(respuesta() as never as Parameters<typeof columnas>[0]), lluvia: [], oni: [] });
    expect(c.map((x) => x.semana)).toEqual([44, 45, 46, 47, 48, 49]);
    expect(c.filter((x) => x.futura).map((x) => x.semana)).toEqual([49]);
    expect([numeroSemana('2025-12-28'), numeroSemana('2026-01-04')]).toEqual([53, 1]);
  });
});
