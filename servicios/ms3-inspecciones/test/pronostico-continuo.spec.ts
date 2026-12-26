import { BASE_IPO, generar } from '../src/demo/generador';
import { baseContinua, Nivel, semanasDemo, serieDe } from '../src/demo/pronostico';
import { manifiestoDePrueba } from './manifiesto-demo';

/** Los del modelo de ms7: tasas por 100 000 donde empiezan MEDIO, ALTO y MUY_ALTO. */
const CORTES = [2.06, 7.15, 19.71];
const AHORA = new Date('2026-12-20T15:00:00Z');
/** 757 700 habitantes: 100 000 habitantes por cada 7,577 casos de tasa 1. */
const punto = (semana: number, nivelRiesgo: Nivel, casos: number) => ({
  anio: 2026, semana, nivelRiesgo, casos, tasaPor100000: casos / 7.577,
});

describe('base del IPO continua entre niveles', () => {
  it('en el centro de cada banda vale la base de ese nivel', () => {
    expect(baseContinua('MEDIO', (2.06 + 7.15) / 2, CORTES)).toBeCloseTo(BASE_IPO.MEDIO, 6);
    expect(baseContinua('ALTO', (7.15 + 19.71) / 2, CORTES)).toBeCloseTo(BASE_IPO.ALTO, 6);
    expect(baseContinua('BAJO', 0.1, CORTES)).toBeCloseTo(BASE_IPO.BAJO, 6);
    expect(baseContinua('MUY_ALTO', 80, CORTES)).toBeCloseTo(BASE_IPO.MUY_ALTO, 6);
  });

  it('al cruzar de MEDIO a ALTO no salta', () => {
    const antes = baseContinua('MEDIO', 7.14, CORTES);
    const despues = baseContinua('ALTO', 7.16, CORTES);
    expect(despues).toBeGreaterThan(antes);
    expect(despues - antes).toBeLessThan(0.005);
  });

  it('respeta la banda del nivel: si el canal lo frenó en MEDIO, no pasa del corte', () => {
    expect(baseContinua('MEDIO', 30, CORTES)).toBe(baseContinua('MEDIO', 7.15, CORTES));
  });

  it('cada semana lleva su base según los casos estimados', () => {
    const respuesta = { cortesRiesgo: CORTES, pronostico: [punto(50, 'MEDIO', 50.4), punto(51, 'ALTO', 64.1)] };
    const { serie } = serieDe(respuesta, semanasDemo(AHORA).slice(-2));
    expect(serie[0].base!).toBeGreaterThan(BASE_IPO.MEDIO);
    expect(serie[1].base!).toBeLessThan(BASE_IPO.ALTO);
    expect(serie[1].base! - serie[0].base!).toBeLessThan(0.05);
    expect(serie.map((s) => [s.nivel, s.casos])).toEqual([['MEDIO', 50.4], ['ALTO', 64.1]]);
  });

  it('sin cortes no hay con qué interpolar y el generador usa la base del nivel', () => {
    const { serie } = serieDe({ pronostico: [punto(51, 'ALTO', 64)] }, semanasDemo(AHORA).slice(-1));
    expect(serie[0].base).toBeUndefined();
  });

  it('el generador usa la base de la semana', () => {
    const manifiesto = manifiestoDePrueba();
    const huevos = (base: number) => generar({
      manifiesto, ahora: AHORA, tecnicoDemo: 4,
      pronostico: semanasDemo(AHORA).map((semana) => ({ semana, nivel: 'ALTO' as const, casos: 60, base })),
    }).lecturas.filter((l) => l.huevos > 0).length;
    expect(huevos(0.1)).toBeLessThan(huevos(BASE_IPO.ALTO));
  });
});

describe('semanas de historia que el pronóstico no cubre', () => {
  const observado = (semana: number, casos: number) => ({ anio: 2026, semana, casos });
  const respuesta = {
    cortesRiesgo: CORTES,
    observado: [observado(40, 42), observado(41, 26), observado(45, 65)],
    estimaciones: [punto(45, 'MEDIO', 44.7)],
  };

  it('usan los casos observados, con el nivel que dan los cortes, y lo avisan', () => {
    const { serie, avisos } = serieDe(respuesta, semanasDemo(AHORA).slice(5, 7));
    expect(serie.map((s) => [s.semana.id, s.casos, s.nivel])).toEqual([['2026-40', 42, 'MEDIO'], ['2026-41', 26, 'MEDIO']]);
    expect(serie[0].base!).toBeGreaterThan(serie[1].base!);
    expect(avisos[0]).toBe('Sin pronóstico para la semana 2026-40: se usan los casos observados (MEDIO)');
  });

  it('el pronóstico manda sobre lo observado cuando cubre la semana', () => {
    const { serie, avisos } = serieDe(respuesta, semanasDemo(AHORA).slice(10, 11));
    expect([serie[0].casos, serie[0].nivel, avisos.length]).toEqual([44.7, 'MEDIO', 0]);
  });
});
