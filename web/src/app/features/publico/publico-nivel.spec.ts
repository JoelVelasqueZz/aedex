import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Publico } from './publico';

const API = 'http://127.0.0.1:8080/api/publico';
const TENDENCIA = {
  origen: 'REAL', comparacion: null, fechaCorte: '2026-12-12', fuentes: ['MSP'],
  semanas: [{ semana: '2026-49', inicio: '2026-12-06', casos: 106, preliminar: true }],
};
const FRASE = 'Hay muchos más casos de dengue de lo normal';

describe('portada pública: la frase del nivel', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false }))));
  afterEach(() => vi.unstubAllGlobals());

  const frase = async (semaforo: object | null, tendencia: object | null = TENDENCIA) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(Publico);
    const fallo = { status: 503, statusText: 'x' };
    for (const [que, cuerpo] of [['semaforo', semaforo], ['tendencia', tendencia], ['mapa', null]] as const) {
      api.expectOne(`${API}/${que}`).flush(cuerpo ?? {}, cuerpo ? undefined : fallo);
    }
    await new Promise((r) => setTimeout(r));
    await f.whenStable();
    const intro = (f.nativeElement as HTMLElement).querySelector('.intro')!;
    return { texto: intro.querySelector('.nivel')?.textContent ?? null, intro: intro.textContent! };
  };

  it('dice lo mismo que la app, antes del último dato', async () => {
    const { texto, intro } = await frase({ nivel: 'ROJO', fechaInicio: '2026-12-06' });
    expect(texto).toBe(FRASE);
    expect(intro.indexOf(FRASE)).toBeLessThan(intro.indexOf('Último dato'));
  });

  it('cambia con el nivel', async () => {
    expect((await frase({ nivel: 'VERDE', fechaInicio: '2026-12-06' })).texto).toBe('Los casos de dengue son los de siempre');
  });

  it('si habla de otra semana, o no hay último dato, dice de cuál', async () => {
    expect((await frase({ nivel: 'ROJO', fechaInicio: '2026-11-29' })).texto).toBe(`${FRASE}, del 29 de noviembre al 5 de diciembre`);
    TestBed.resetTestingModule();
    expect((await frase({ nivel: 'ROJO', fechaInicio: '2026-12-06' }, null)).texto).toBe(`${FRASE}, del 6 al 12 de diciembre`);
  });

  it('con el dato viejo, un nivel desconocido o un fallo no hay frase, y el último dato sigue', async () => {
    for (const s of [{ nivel: 'SIN_DATOS', fechaInicio: null }, { nivel: 'OTRO', fechaInicio: '2026-12-06' }, null]) {
      const { texto, intro } = await frase(s);
      expect(texto).toBeNull();
      expect(intro).toContain('106 casos');
      TestBed.resetTestingModule();
    }
  });
});
