import { acierto, comparacion, diasDeLaSemana, titular, vigencia } from './respuesta';
import { Previsto } from './tipos';

const p = (fechaInicio: string, semana: number, casos = 50): Previsto => ({
  anio: 2026, semana, fechaInicio, horizonte: 5, casos, inferior: 20, superior: 90, nivelRiesgo: 'ALTO', canal: 'ENCIMA', tasaPor100000: 8,
});
const CUATRO = [p('2026-12-06', 49), p('2026-12-13', 50), p('2026-12-20', 51), p('2026-12-27', 52)];
const en = (dia: string) => vigencia(CUATRO, new Date(`${dia}T15:00:00-05:00`))!;

describe('Vigencia del pronóstico', () => {
  it('marca las semanas que ya pasaron y se fija en la de hoy', () => {
    const v = en('2026-12-23');
    expect(v.semanas.map((s) => s.momento)).toEqual(['pasada', 'pasada', 'actual', 'futura']);
    expect([v.foco.semana, v.quedan, v.vencido]).toEqual([51, 2, false]);
    expect([v.hasta, v.desde]).toEqual(['2 de enero', '3 de enero']);
  });

  it('antes de empezar mira la primera, y el último día sigue vigente', () => {
    expect(en('2026-12-02').foco.semana).toBe(49);
    expect(en('2027-01-02').vencido).toBe(false);
  });

  it('vencido: dice cuántas semanas lleva sin cubrir y se queda con la última', () => {
    const v = en('2027-01-12');
    expect([v.vencido, v.semanasSin, v.quedan, v.foco.semana]).toEqual([true, 2, 0, 52]);
    expect(titular('El Oro', v, 'SUBE')).toBe('El pronóstico de El Oro ya venció');
    expect(en('2027-01-03').semanasSin).toBe(1);
  });

  it('la medianoche es la de Ecuador, no la de Londres', () => {
    expect(vigencia(CUATRO, new Date('2027-01-03T03:00:00Z'))!.vencido).toBe(false);
  });

  it('sin semanas no hay respuesta', () => expect(vigencia([], new Date())).toBeNull());

  it('el titular dice si sube o baja, y no inventa si no se sabe', () => {
    const v = en('2026-12-23');
    expect(titular('El Oro', v, 'SUBE')).toContain('suba en El Oro');
    expect(titular('El Oro', v, 'BAJA')).toContain('baje en El Oro');
    expect(titular('El Oro', v, null)).toBe('Qué se espera del dengue en El Oro');
  });

  it('escribe los días en palabras, también entre dos meses', () => {
    expect(diasDeLaSemana('2026-12-20')).toBe('20 al 26 de diciembre');
    expect(diasDeLaSemana('2026-12-27')).toBe('27 de diciembre al 2 de enero');
  });

  it('dice cuándo repetir el último dato falla menos', () => {
    const e = (mae: number, rmse: number) => ({ n: 9, modelo: { mae, rmse }, base_estacional: { mae: 9, rmse: 9 }, base_persistencia: { mae: 5, rmse: 5 } });
    expect([comparacion({ 1: e(4, 4) }), comparacion({ 1: e(4, 4), 2: e(4, 6) }), comparacion({ 1: e(6, 4) })]).toEqual(['siempre', 'promedio', 'a-veces']);
  });

  it('compara lo estimado con lo ya publicado', () => {
    const o = (fechaInicio: string, casos: number) => ({ anio: 2026, semana: 0, fechaInicio, casos, preliminar: true });
    expect(acierto(CUATRO, [o('2026-12-06', 88), o('2026-12-13', 95)])).toEqual({ total: 2, dentro: 1, encima: 2, semanas: [49, 50] });
    expect(acierto(CUATRO, [])).toBeNull();
  });
});
