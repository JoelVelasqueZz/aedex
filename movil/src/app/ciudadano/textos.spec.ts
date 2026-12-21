import { TEXTO_ESTADO, TEXTO_MOTIVO } from './reporte';
import { NIVELES } from '../ui/semaforo';
import { NOTA_PANEL, interpretarSemaforo, textoIncertidumbre, textoRango, textosRazones } from '../core/semaforo';
import { CANTONES, textoCanton } from '../core/canton';
import { itemsDe } from './patio';
import { opcionesRecordatorio, PLAN_PREDETERMINADO } from './recordatorio';
import { textosTarjeta } from './tarjeta';

/**
 * Lo que la app nunca dice: nada de alarma, diagnóstico ni síntomas. Cada frase que la app compone
 * o muestra de la semana, del cantón o del patio pasa por aquí.
 */
export const PROHIBIDAS = [
  /brote/i, /epidemi/i, /inminente/i, /p[aá]nico/i, /alarm(a|ante)/i, /mortal|muerte|letal/i, /contagi/i, /sospechos/i,
  /autodiagn/i, /s[ií]ntoma/i, /tienes dengue|tiene dengue/i, /emergencia sanitaria/i, /peligro/i,
];

const todas = (): string[] => {
  const frases: string[] = [];
  const base = {
    nivel: 'ROJO', anio: 2026, semana: 3, fechaInicio: '2026-01-11', preliminar: true, desactualizado: false, nivelPanel: 'ALTO', datosHasta: '2026-01-10',
    pronostico: [{ inferior: 10, superior: 20 }],
  };
  for (const casos of [5, 20, 80]) {
    for (const tendencia of ['SUBE', 'BAJA', 'ESTABLE']) {
      const s = interpretarSemaforo({
        ...base,
        razones: [{ codigo: 'CASOS_VS_HABITUAL', casos, p25: 9, p75: 15, p90: 24 }, { codigo: 'TENDENCIA', tendencia }, { codigo: 'PRELIMINAR' }],
      })!;
      for (const hoy of [new Date(2026, 0, 12), new Date(2026, 7, 12)]) frases.push(...textosRazones(s, hoy).map((r) => r.texto));
      frases.push(textoIncertidumbre(s), textoRango(s)!);
    }
  }
  frases.push(NOTA_PANEL, ...Object.values(TEXTO_ESTADO), ...Object.values(TEXTO_MOTIVO));
  for (const n of Object.values(NIVELES)) frases.push(n.texto, n.guia);
  for (const c of CANTONES) for (const t of ['SUBE', 'BAJA', 'ESTABLE', null] as const) frases.push(textoCanton({ canton: c, tendencia: t, lecturas: 9, origen: 'SIMULADO' }));
  for (const mes of [0, 6]) for (const nino of [true, false]) frases.push(...itemsDe(new Date(2026, mes, 10), nino).map((i) => i.texto));
  const [n] = opcionesRecordatorio(PLAN_PREDETERMINADO).notifications;
  frases.push(n.title!, n.body!);
  const t = textosTarjeta(3, 5, new Date(2026, 5, 10));
  frases.push(t.titulo, t.semana, t.avance, t.pie);
  return frases;
};

describe('palabras que la app no usa', () => {
  it('ningún texto sobre la semana, el cantón o el patio las contiene', () => {
    const frases = todas();
    expect(frases.length).toBeGreaterThan(100);
    const malas = frases.filter((f) => PROHIBIDAS.some((p) => p.test(f)));
    expect(malas).toEqual([]);
  });

  it('la lista sí detecta lo que prohíbe', () => {
    for (const f of ['Hay un brote inminente', 'Epidemia en tu cantón', 'Si tienes síntomas', 'Casos sospechosos cerca']) {
      expect(PROHIBIDAS.some((p) => p.test(f))).toBe(true);
    }
  });
});
