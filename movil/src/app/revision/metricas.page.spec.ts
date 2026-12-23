import { TestBed } from '@angular/core/testing';
import { ApiRevision } from './api-revision';
import { MetricasPage } from './metricas.page';
import { FilaIndicador, interpretarResumen } from './revision';

const resumen = interpretarResumen({
  total: 5,
  por_estado: { RECIBIDO: 3, ATENDIDO: 2 },
  por_tipo: { LLANTA: 4, TANQUE: 1 },
  por_canton: { Machala: 5, Pasaje: 0 },
  ultimos_7_dias: 4,
  sin_revisar_mas_de_48h: 1,
  por_dia: [{ dia: '2026-12-21', n: 1 }, { dia: '2026-12-22', n: 0 }, { dia: '2026-12-23', n: 4 }],
});
const fila = (semana: string, positivas: number, origen = 'CAMPO') =>
  ({ semana, ovitrampas_leidas: 10, ovitrampas_positivas: positivas, origen }) as unknown as FilaIndicador;

describe('Métricas', () => {
  const api = { resumen: vi.fn(), indicadores: vi.fn() };

  beforeEach(() => {
    api.resumen.mockReset().mockResolvedValue(resumen);
    api.indicadores.mockReset().mockResolvedValue([fila('2026-50', 2), fila('2026-51', 5)]);
    TestBed.configureTestingModule({ providers: [{ provide: ApiRevision, useValue: api }] });
  });

  async function abrir(): Promise<HTMLElement> {
    const f = TestBed.createComponent(MetricasPage);
    await f.componentInstance.ionViewWillEnter();
    await f.whenStable();
    return f.nativeElement as HTMLElement;
  }
  const filas = (raiz: HTMLElement, lista: string) =>
    [...raiz.querySelectorAll(`${lista} li`)].map((li) => [li.querySelector('.nombre')!.textContent, li.querySelector('.dato')!.textContent]);

  it('los estados y los tipos con cero no gastan una fila', async () => {
    const raiz = await abrir();
    expect(filas(raiz, '.estados')).toEqual([['Recibido', '3'], ['Atendido', '2']]);
    const tipos = filas(raiz, '.tipos');
    expect(tipos.map(([, n]) => n)).toEqual(['4', '1']);
    expect(raiz.textContent).toContain('Machala');
    expect(raiz.textContent).not.toContain('Pasaje');
  });

  it('el punto final del gráfico va fuera del SVG estirado y es redondo', async () => {
    const raiz = await abrir();
    const graficos = [...raiz.querySelectorAll('.ui-sparkline')];
    expect(graficos).toHaveLength(2);
    for (const g of graficos) {
      expect(g.querySelector('svg circle')).toBeNull();
      const punto = g.querySelector<HTMLElement>(':scope > .ui-sparkline__punto')!;
      expect(parseFloat(punto.style.left)).toBeCloseTo(95, 0); // el último valor, a la derecha
      expect(parseFloat(punto.style.top)).toBeGreaterThanOrEqual(0);
      expect(parseFloat(punto.style.top)).toBeLessThanOrEqual(100);
    }
  });

  it('sin reportes lo dice, sin listas vacías', async () => {
    api.resumen.mockResolvedValue(interpretarResumen({}));
    const raiz = await abrir();
    expect(raiz.textContent).toContain('Todavía no hay reportes');
    expect(raiz.querySelector('.estados, .tipos')).toBeNull();
  });

  it('si falla el resumen, lo dice con un solo «Reintentar» y el índice sigue a la vista', async () => {
    api.resumen.mockRejectedValue(new Error('No hay conexión con el servidor'));
    const raiz = await abrir();
    const reintentar = [...raiz.querySelectorAll('button')].filter((b) => b.textContent!.trim() === 'Reintentar');
    expect(reintentar).toHaveLength(1);
    expect(raiz.textContent).toContain('50 %');
  });

  it('si falla todo, un solo aviso con un solo «Reintentar»', async () => {
    api.resumen.mockRejectedValue(new Error('No hay conexión con el servidor'));
    api.indicadores.mockRejectedValue(new Error('No hay conexión con el servidor'));
    const raiz = await abrir();
    expect(raiz.querySelectorAll('ui-banner')).toHaveLength(1);
    expect([...raiz.querySelectorAll('button')].filter((b) => b.textContent!.trim() === 'Reintentar')).toHaveLength(1);
    expect(raiz.querySelector('h2')).toBeNull();
  });

  it('si falla el índice no dice que no hay lecturas', async () => {
    api.indicadores.mockRejectedValue(new Error('x'));
    const raiz = await abrir();
    expect(raiz.textContent).toContain('No se pudo cargar este dato');
    expect(raiz.textContent).not.toContain('Todavía no hay lecturas');
  });
});
