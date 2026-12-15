import { agruparSemanas, topBarrios } from './resumen-datos';
import { Densidad } from '../mapa/tipos';

const foco = (fecha: string, huevos: number) => ({ fecha: new Date(fecha), huevos });
const barrio = (nombre: string, focos: number) => ({ barrio_id: nombre, nombre: `${nombre} (simulado)`, focos }) as Densidad;

describe('Datos de los gráficos del Resumen', () => {
  it('agrupa las últimas 12 semanas, con las vacías en cero y en orden', () => {
    // Semanas 2026: 47 empieza el 22 nov, 49 el 6 dic
    const s = agruparSemanas([foco('2026-11-24T13:00:00Z', 10), foco('2026-12-08T13:00:00Z', 40), foco('2026-12-09T13:00:00Z', 5)], new Date('2026-12-06T05:00:00Z'));
    expect(s).toHaveLength(12);
    expect(s[0].semana).toBe(38);
    expect(s.slice(-3).map((x) => [x.semana, x.focos, x.huevos])).toEqual([[47, 1, 10], [48, 0, 0], [49, 2, 45]]);
    expect(s.at(-1)!.desde).toBe('06/12');
  });

  it('deja fuera lo anterior a las 12 semanas', () => {
    const s = agruparSemanas([foco('2026-01-10T13:00:00Z', 99)], new Date('2026-12-06T05:00:00Z'));
    expect(s.reduce((a, x) => a + x.huevos, 0)).toBe(0);
  });

  it('ordena los barrios por focos, quita los de cero y el «(simulado)», y corta', () => {
    const lista = [barrio('Norte', 2), barrio('Sur', 0), barrio('Centro', 5), barrio('Este', 2)];
    expect(topBarrios(lista, 2)).toEqual([{ nombre: 'Centro', valor: 5 }, { nombre: 'Este', valor: 2 }]);
    expect(topBarrios(lista, 8)).toHaveLength(3);
  });
});
