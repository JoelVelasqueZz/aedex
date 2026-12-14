import { METRICAS, clases, claseDe, formatear } from './coropleta';

const metrica = (id: string) => METRICAS.find((m) => m.id === id)!;

describe('coropleta', () => {
  it('ofrece las tres métricas, con unidades y sin la palabra «positivas»', () => {
    expect(METRICAS.map((m) => m.nombre)).toEqual(['Focos por km²', 'Huevos totales', 'Ovitrampas con focos']);
    expect(METRICAS.every((m) => m.unidad)).toBe(true);
  });

  it('cuatro intervalos iguales desde 0 hasta el máximo', () => {
    const c = clases([0, 50, 100, 200], metrica('huevos'));
    expect(c.map((x) => x.etiqueta)).toEqual(['0 a 50', '51 a 100', '101 a 150', '151 a 200']);
    expect([0, 50, 51, 200].map((v) => claseDe(v, c))).toEqual([0, 0, 1, 3]);
  });

  it('con decimales los intervalos se leen sin solaparse', () => {
    const c = clases([0.5, 2], metrica('focos_por_km2'));
    expect(c.map((x) => x.etiqueta)).toEqual(['0 a 0,5', 'más de 0,5 a 1', 'más de 1 a 1,5', 'más de 1,5 a 2']);
    expect(claseDe(0.5, c)).toBe(0);
    expect(claseDe(0.51, c)).toBe(1);
  });

  it('con pocos valores enteros no repite intervalos', () => {
    const c = clases([0, 1, 2], metrica('ovitrampas_con_focos'));
    expect(c.map((x) => x.etiqueta)).toEqual(['0 a 1', '2']);
  });

  it('todo en cero es una sola clase', () => {
    expect(clases([0, 0], metrica('huevos')).map((x) => x.etiqueta)).toEqual(['0']);
    expect(formatear(1234.5)).toBe('1234,5');
  });
});
