import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Simulado } from '../../core/simulado';
import { OperacionSemanal } from './operacion-semanal';

const API = 'http://127.0.0.1:8080/api';
const RANKING = `${API}/epi/ranking?semana=`;
const COBERTURA = `${API}/trampas/cobertura?semana=`;
const PARTICIPACION = `${API}/inspecciones/participacion?semana=`;

const zona = (zona_id: string, ipo: number, leidas: number, positivas: number, origen = 'SIMULADO') => ({
  zona_id, zona_nombre: `Zona ${zona_id}`, parroquia: 'Machala', indice_positividad: ipo,
  ovitrampas_leidas: leidas, ovitrampas_positivas: positivas, origen,
});
const ranking = (semana: string, zonas: object[] = [zona('a', 75, 4, 3), zona('b', 50, 2, 1)], con = 'redis') => ({
  semana, calculado_con: con, zonas, sin_lecturas: [{ zona_id: 'c', zona_nombre: 'Zona c' }],
});
const cifras = (activas: number, visitadas: number) => ({
  activas, visitadas, pendientes: activas - visitadas, porcentaje: activas ? Math.round((visitadas / activas) * 1000) / 10 : null,
});
const cobertura = (semana: string, visitadas = 3) => ({
  semana, calculado_con: 'redis', total: cifras(5, visitadas),
  zonas: [{ zona_id: 'z-demo', ...cifras(5, visitadas) }],
});
const participacion = (semana: string, unicos = 7, origen: string | null = 'SIMULADO') => ({
  semana, calculado_con: 'redis', aproximado: true, unicos, origen,
  semana_anterior: { semana: '2026-49', unicos: 4 }, ultimas_4_semanas: 11,
});

describe('OperacionSemanal', () => {
  let vista: ComponentFixture<OperacionSemanal>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const tarjetas = () => [...el().querySelectorAll<HTMLElement>('app-tarjeta-grafico')];
  const texto = (i: number) => tarjetas()[i].textContent!.replace(/\s+/g, ' ');
  const selector = (i: number) => tarjetas()[i].querySelector('select')!;
  const boton = (i: number) =>
    [...tarjetas()[i].querySelectorAll('button')].find((b) => b.textContent!.includes('Ver la semana'));
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  const pedida = (url: string) => api.expectOne(url);
  const crear = async (mostrar = true, ahora = '2026-12-19T15:00:00Z') => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(ahora));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(Simulado).usar(mostrar);
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(OperacionSemanal);
    vista.autoDetectChanges();
    await asentar();
  };
  const zonas = () => pedida(`${API}/zonas`).flush([{ id: 'z-demo', nombre: 'Zona demo' }]);
  const cargar = async (mostrar = true, r: object = ranking('2026-50'), c: object = cobertura('2026-50'), p: object = participacion('2026-50')) => {
    await crear(mostrar);
    zonas();
    pedida(`${RANKING}2026-50`).flush(r);
    pedida(`${COBERTURA}2026-50`).flush(c);
    pedida(`${PARTICIPACION}2026-50`).flush(p);
    await asentar();
  };
  const elegir = async (i: number, semana: string) => {
    selector(i).value = semana;
    selector(i).dispatchEvent(new Event('change'));
    await asentar();
  };

  afterEach(() => vi.useRealTimers());

  it('tiene tres tarjetas con su selector: la semana actual y las 4 anteriores', async () => {
    await cargar();
    expect(tarjetas().map((t) => t.querySelector('h2')!.textContent)).toEqual([
      'Ovitrampas con huevos, por zona', 'Cobertura de ovitrampas', 'Ciudadanos que reportan',
    ]);
    for (const i of [0, 1, 2]) {
      expect([...selector(i).options].map((o) => o.value)).toEqual(['2026-50', '2026-49', '2026-48', '2026-47', '2026-46']);
      expect(selector(i).value).toBe('2026-50');
      expect(selector(i).options[0].textContent!.trim()).toBe('Semana 50 (actual)');
      expect(selector(i).options[1].textContent!.trim()).toBe('Semana 49');
      expect(selector(i).getAttribute('aria-label')).toContain('Semana');
    }
  });

  it('las semanas cruzan el año', async () => {
    await crear(true, '2026-01-07T15:00:00Z');
    expect([...selector(0).options].map((o) => o.value)).toEqual(['2026-01', '2025-53', '2025-52', '2025-51', '2025-50']);
  });

  it('el ranking muestra IPO en orden, leídas y aparte las zonas sin lecturas', async () => {
    await cargar();
    const t = texto(0);
    expect(t.indexOf('Zona a')).toBeLessThan(t.indexOf('Zona b'));
    expect(t).toContain('75 %');
    expect(t).toContain('4 ovitrampas leídas, 3 positivas');
    expect(t).toContain('Sin lecturas (no cuentan como 0 %): Zona c');
    expect(tarjetas()[0].querySelectorAll('rect')).toHaveLength(2);
    expect(tarjetas()[0].querySelector('rect')!.getAttribute('width')).toBe('75.0%');
  });

  it('la cobertura y la participación muestran sus cifras', async () => {
    await cargar();
    expect(texto(1)).toContain('3 de 5 ovitrampas visitadas (60 %)');
    expect(texto(1)).toContain('Zona demo');
    expect(texto(1)).toContain('3 de 5');
    expect(texto(2)).toContain('7 personas en la semana 50 (aproximado)');
    expect(texto(2)).toContain('Semana anterior: 4');
    expect(texto(2)).toContain('Últimas 4 semanas: 11');
  });

  it('con el interruptor en true no repite la etiqueta: la lleva el encabezado de la pantalla', async () => {
    await cargar(true);
    expect(el().textContent).not.toContain('SIMULADO');
    for (const i of [0, 1, 2]) expect(tarjetas()[i].querySelector('.fuente')!.textContent).toMatch(/Fuente: \S+/);
  });

  it('con el interruptor en true distingue lo leído en campo y la mezcla', async () => {
    await cargar(true, ranking('2026-50', [zona('a', 75, 4, 3), zona('b', 50, 2, 1, 'MIXTO'), zona('d', 10, 10, 1, 'CAMPO')]));
    expect(texto(0)).toContain('2 ovitrampas leídas, 1 positiva, de campo y simuladas');
    expect(texto(0)).toContain('10 ovitrampas leídas, 1 positiva, dato de campo');
  });

  it('con el interruptor en false no aparece «simulado» en ninguna tarjeta, y lo leído en campo se sigue viendo', async () => {
    await cargar(false, ranking('2026-50', [zona('a', 75, 4, 3), zona('b', 50, 2, 1, 'MIXTO'), zona('d', 10, 10, 1, 'CAMPO')]));
    expect(el().textContent!.toLowerCase()).not.toContain('simulad');
    expect(texto(0)).toContain('4 ovitrampas leídas, 3 positivas');
    expect(texto(0)).toContain('10 ovitrampas leídas, 1 positiva, dato de campo');
    // La mezcla solo se explica con la etiqueta encendida: apagada, no se nombra lo simulado
    expect(texto(0)).not.toContain('de campo y simuladas');
  });

  it('avisa cuando la cifra se recalculó desde el registro completo', async () => {
    await cargar(true, ranking('2026-50', undefined, 'mongodb'));
    expect(texto(0)).toContain('Cifra recalculada desde el registro completo');
    expect(texto(1)).not.toContain('Cifra recalculada');
  });

  it('elegir una semana la pide solo en esa tarjeta', async () => {
    await cargar();
    await elegir(1, '2026-48');
    pedida(`${COBERTURA}2026-48`).flush(cobertura('2026-48', 5));
    await asentar();
    api.verify();
    expect(texto(1)).toContain('5 de 5 ovitrampas visitadas');
    expect(selector(0).value).toBe('2026-50');
  });

  it('una respuesta tardía de otra semana no pisa la elegida', async () => {
    await crear();
    zonas();
    const vieja: TestRequest = pedida(`${COBERTURA}2026-50`);
    await elegir(1, '2026-49');
    pedida(`${COBERTURA}2026-49`).flush(cobertura('2026-49', 1));
    await asentar();
    vieja.flush(cobertura('2026-50', 4));
    await asentar();
    expect(texto(1)).toContain('1 de 5 ovitrampas visitadas');
  });

  const vacias = () => cargar(true, ranking('2026-50', []), cobertura('2026-50', 0), participacion('2026-50', 0, null));

  it('una semana sin lecturas lo dice en lugar de dibujar ceros, y no cambia sola de semana', async () => {
    await vacias();
    expect(texto(0)).toContain('Sin lecturas esta semana');
    expect(texto(1)).toContain('Sin lecturas esta semana');
    expect(texto(2)).toContain('Sin reportes esta semana');
    expect(el().querySelectorAll('rect')).toHaveLength(0);
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(0);
    for (const i of [0, 1, 2]) {
      expect(selector(i).value).toBe('2026-50');
      expect(boton(i)!.textContent!.trim()).toBe('Ver la semana 49');
    }
    api.verify();
  });

  it('el botón lleva a la semana anterior', async () => {
    await vacias();
    boton(0)!.click();
    await asentar();
    pedida(`${RANKING}2026-49`).flush(ranking('2026-49'));
    await asentar();
    expect(selector(0).value).toBe('2026-49');
    expect(texto(0)).toContain('Zona a');
    expect(selector(1).value).toBe('2026-50');
  });

  it('en una semana pasada vacía la nombra, y en la más antigua no ofrece otra', async () => {
    await cargar();
    await elegir(0, '2026-47');
    pedida(`${RANKING}2026-47`).flush(ranking('2026-47', []));
    await asentar();
    expect(texto(0)).toContain('Sin lecturas en la semana 47');
    expect(boton(0)!.textContent!.trim()).toBe('Ver la semana 46');
    boton(0)!.click();
    await asentar();
    pedida(`${RANKING}2026-46`).flush(ranking('2026-46', []));
    await asentar();
    expect(texto(0)).toContain('Sin lecturas en la semana 46');
    expect(boton(0)).toBeUndefined();
  });

  it('cada tarjeta falla y se reintenta por separado; un error no es un estado vacío', async () => {
    await crear();
    zonas();
    pedida(`${RANKING}2026-50`).flush({}, { status: 503, statusText: 'x' });
    pedida(`${COBERTURA}2026-50`).flush(cobertura('2026-50'));
    pedida(`${PARTICIPACION}2026-50`).flush(participacion('2026-50'));
    await asentar();
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(1);
    expect(texto(0)).not.toContain('Sin lecturas esta semana');
    expect(texto(1)).toContain('3 de 5');
    tarjetas()[0].querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    pedida(`${RANKING}2026-50`).flush(ranking('2026-50'));
    await asentar();
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(0);
  });

  it('si no hay nombres de zona usa el id', async () => {
    await crear();
    pedida(`${API}/zonas`).flush({}, { status: 503, statusText: 'x' });
    pedida(`${RANKING}2026-50`).flush(ranking('2026-50'));
    pedida(`${COBERTURA}2026-50`).flush(cobertura('2026-50'));
    pedida(`${PARTICIPACION}2026-50`).flush(participacion('2026-50'));
    await asentar();
    expect(texto(1)).toContain('z-demo');
  });
});
