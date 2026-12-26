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
  /** Solo se fija el reloj: miércoles de la semana 49, la del pronóstico de prueba. */
  const abrir = async (p: object, hoy = '2026-12-09T15:00:00-05:00', desde = '2026-44') => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(hoy) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const vista = TestBed.createComponent(Pronostico);
    const api = TestBed.inject(HttpTestingController);
    api.expectOne(`${BASE}/ml/pronostico?provincia=EL_ORO&semanas=16`).flush(p);
    await new Promise((r) => setTimeout(r));
    api.expectOne(`${BASE}/datos/series?provincia=EL_ORO&desde=${desde}`).flush({ clima: [{ fechaInicio: '2026-11-01T00:00:00Z', lluviaMm: 12 }] });
    api.expectOne(`${BASE}/datos/enos`).flush([{ anio: 2026, mes: 11, oni: 2.7 }]);
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
    return vista.nativeElement as HTMLElement;
  };

  const comparacion = (el: HTMLElement) =>
    [...el.querySelectorAll('.comparacion > div')].map((x) => [...x.children].map((c) => c.textContent!.replace(/\s+/g, ' ').trim()).join(' | '));

  afterEach(() => vi.useRealTimers());

  it('muestra riesgo, tendencia, la nota de la última semana confirmada y el marcador preliminar', async () => {
    const el = await abrir(respuesta());
    expect(el.textContent).toContain('Riesgo: Alto');
    expect(el.textContent).toContain('Sube');
    expect(el.textContent).toContain('El pronóstico parte de la semana 44, última semana confirmada');
    expect(el.textContent).toContain('No es un diagnóstico clínico');
    expect(el.querySelectorAll('app-linea-tiempo .marco circle.hueco').length).toBe(1);
    expect(el.querySelectorAll('app-linea-tiempo .marco circle.lleno').length).toBe(1);
  });

  it('vigente: primero la respuesta, con la semana, el margen y cuánto dura', async () => {
    const el = await abrir(respuesta());
    expect(el.querySelector('h1')!.textContent).toBe('Se espera que el dengue suba en El Oro');
    const dicho = el.querySelector('.dicho')!.textContent!.replace(/\s+/g, ' ');
    expect(comparacion(el)).toEqual(['Últimas confirmadas | 41 casos | por semana, en promedio', 'Esta semana | 50 casos | estimados, 6 al 12 de diciembre']);
    expect(dicho).toContain('Pueden ser desde 20 hasta 90.');
    expect(dicho).toContain('Vigente hasta el 12 de diciembre');
    expect(dicho).toContain('Los 88 casos del 29 de noviembre al 5 de diciembre no se usan para comparar porque el Ministerio aún no los confirma y pueden cambiar.');
    expect(el.querySelector('app-linea-tiempo .sin')).toBeNull();
    expect(el.querySelectorAll('app-linea-tiempo .marco circle.previsto:not(.previa)').length).toBe(1);
  });

  it('compara el promedio confirmado con lo estimado, cada cifra con sus fechas', async () => {
    const semanas = [semana('2026-10-18', 42), semana('2026-10-25', 43), semana('2026-11-01', 44), semana('2026-11-08', 45)];
    const el = await abrir(respuesta({
      referenciaTendencia: { semanas, casosPromedio: 51.75 },
      pronostico: [{ ...previsto('2026-12-06', 49, 5), casos: 77 }, { ...previsto('2026-12-13', 50, 6), casos: 93 }],
    }));
    expect(comparacion(el)).toEqual([
      'Últimas confirmadas | 52 casos | por semana, en promedio, del 18 de octubre al 14 de noviembre',
      'Esta semana | 77 casos | estimados, 6 al 12 de diciembre',
      'Promedio de 2 semanas | 85 casos | estimados por semana, en promedio, del 6 al 19 de diciembre',
    ]);
  });

  it('vencido: lo dice en el título, no lo da por actual y deja el hueco a la vista', async () => {
    const el = await abrir(respuesta(), '2026-12-23T15:00:00-05:00');
    expect(el.querySelector('h1')!.textContent).toBe('El pronóstico de El Oro ya venció');
    const dicho = el.querySelector('.dicho')!.textContent!;
    expect(dicho).toContain('Van 2 semanas sin estimación, contando esta');
    expect(dicho).not.toContain('esta semana,');
    expect(el.querySelector('app-linea-tiempo .sin')).not.toBeNull();
    expect(el.querySelector('app-linea-tiempo .marco')!.textContent!.replace(/\s+/g, ' ')).toMatch(/Sin ?pronóstico/);
  });

  it('explica por qué la app ciudadana y el panel no dicen lo mismo', async () => {
    const el = await abrir(respuesta({ semaforo: { nivel: 'ROJO', semana: 48, casos: 88, referencia: { p25: 4.8, p75: 19.2, p90: 24.7 } } }));
    const texto = el.querySelector('app-dos-medidas')!.textContent!;
    expect(texto).toContain('Muy alto: hay muchos más casos de dengue de lo normal');
    expect(texto).toContain('lo normal era de 5 a 19');
    expect(texto).toContain('Riesgo: Alto');
  });

  it('el gráfico se recorre con el teclado y dice si la cifra es real o estimada', async () => {
    const el = await abrir(respuesta());
    const marco = el.querySelector<HTMLElement>('app-linea-tiempo .marco')!;
    const pulsar = async (key: string) => {
      marco.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
      await new Promise((r) => setTimeout(r));
      return el.querySelector('app-linea-tiempo .ficha')?.textContent;
    };
    expect(await pulsar('ArrowLeft')).toContain('estimados, entre 20 y 90');
    expect(await pulsar('ArrowLeft')).toContain('casos publicados, sin confirmar');
    expect(await pulsar('Escape')).toBeUndefined();
  });

  it('como tabla: primero lo reciente y lo estimado, y todo lo demás al pedirlo', async () => {
    const dia = (i: number) => new Date(Date.UTC(2026, 10, 1) - i * 7 * 86_400_000).toISOString().slice(0, 10);
    const viejas = Array.from({ length: 20 }, (_, i) => ({ ...semana(dia(20 - i), 0), casos: 5, preliminar: false }));
    const r = respuesta();
    const el = await abrir({ ...r, observado: [...viejas, ...r.observado] }, undefined, '2026-00');
    const pulsar = async (texto: string) => {
      [...el.querySelectorAll('button')].find((b) => b.textContent!.trim().startsWith(texto))!.click();
      await new Promise((x) => setTimeout(x));
    };
    expect(el.textContent).not.toContain('hace un año');
    await pulsar('1 año');
    expect(el.textContent).toContain('Los de hace un año también son casos reales');
    expect(el.querySelector('app-linea-tiempo .leyenda')!.textContent).toContain('Casos reales, confirmados');
    await pulsar('6 meses');
    await pulsar('Ver como tabla');
    const filas = () => [...el.querySelectorAll('app-tabla-semanas tbody tr')].map((f) => [...f.children].map((c) => c.textContent!.replace(/\s+/g, ' ').trim()).join(' | '));
    expect(filas()).toHaveLength(12);
    expect(filas()[0]).toBe('49 6 al 12 de diciembre, esta semana | Estimado | — | 50 | 20 a 90');
    expect(filas()[1]).toContain('48 29 de noviembre al 5 de diciembre | Real, sin confirmar | 88');
    expect(filas()[2]).toContain('Sin datos');
    expect(filas()[5]).toContain('Real, confirmado | 45');
    await pulsar('Ver todas, 26 semanas');
    expect(filas()).toHaveLength(26);
    await pulsar('Ver solo las recientes');
    expect(filas()).toHaveLength(12);
  });

  describe('todas las provincias', () => {
    const provincia = (codigo: string, nombre: string, nivelRiesgo: string) => ({ provincia: codigo, nombre, disponible: true, motivo: null, nivelRiesgo, tendencia: 'SUBE', proximaSemana: previsto('2026-12-06', 49, 5) });
    const conDos = async () => {
      const vista = await abrir(respuesta(), '2026-12-16T15:00:00-05:00');
      const api = TestBed.inject(HttpTestingController);
      api.expectOne(`${BASE}/ml/riesgo`).flush({ provincias: [provincia('EL_ORO', 'El Oro', 'MEDIO'), provincia('GUAYAS', 'Guayas', 'MEDIO')] });
      api.expectOne(`${BASE}/ml/modelo`).flush({ receta: { rezago_oni: null, objetivo: 'log' }, metricas: { porHorizonte: {} }, aporteOni: null });
      await new Promise((r) => setTimeout(r, 30));
      await new Promise((r) => setTimeout(r, 30));
      const tarjeta = [...vista.querySelectorAll('.detalle app-tarjeta-grafico')][0];
      expect(tarjeta.querySelector('h2')!.textContent).toBe('Todas las provincias');
      tarjeta.querySelector('header')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 30));
      return { api, tarjeta };
    };
    const una = (c: string) => `${BASE}/ml/pronostico?provincia=${c}&semanas=16`;

    it('al abrirla pide cada una y muestra la semana en curso, no la primera del pronóstico', async () => {
      const { api, tarjeta } = await conDos();
      const actual = { ...previsto('2026-12-13', 50, 6), casos: 64, nivelRiesgo: 'MUY_ALTO' };
      api.expectOne(una('EL_ORO')).flush(respuesta({ pronostico: [previsto('2026-12-06', 49, 5), { ...actual, nivelRiesgo: 'ALTO' }] }));
      api.expectOne(una('GUAYAS')).flush(respuesta({ provincia: 'GUAYAS', nombre: 'Guayas', pronostico: [previsto('2026-12-06', 49, 5), actual] }));
      await new Promise((r) => setTimeout(r, 30));
      expect(tarjeta.querySelector('h2')!.textContent).toBe('Todas las provincias, semana 50');
      const filas = [...tarjeta.querySelectorAll('tbody tr')].map((f) => f.textContent!.replace(/\s+/g, ' ').trim());
      expect(filas[0]).toMatch(/^Guayas.*Muy alto.*64/);
      expect(filas[1]).toMatch(/^El Oro.*Alto.*64/);
    });

    it('si falla, deja la primera semana y dice cuál es', async () => {
      const { api, tarjeta } = await conDos();
      api.expectOne(una('EL_ORO')).flush({}, { status: 503, statusText: 'x' });
      api.expectOne(una('GUAYAS')).flush(respuesta());
      await new Promise((r) => setTimeout(r, 30));
      expect(tarjeta.querySelector('h2')!.textContent).toBe('Todas las provincias, semana 49');
      expect(tarjeta.textContent).toContain('No se pudo consultar la semana actual');
    });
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
    expect(el.textContent).toContain('Fuente: Ministerio de Salud Pública');
  });

  it('alinea las columnas semana a semana, sin saltos', () => {
    const c = columnas({ ...(respuesta() as never as Parameters<typeof columnas>[0]), lluvia: [], oni: [] });
    expect(c.map((x) => x.semana)).toEqual([44, 45, 46, 47, 48, 49]);
    expect(c.filter((x) => x.futura).map((x) => x.semana)).toEqual([49]);
    expect([numeroSemana('2025-12-28'), numeroSemana('2026-01-04')]).toEqual([53, 1]);
  });
});
