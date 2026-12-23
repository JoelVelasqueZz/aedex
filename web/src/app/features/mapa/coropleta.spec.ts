import { METRICAS, clases, claseDe, formatear } from './coropleta';

const metrica = (id: string) => METRICAS.find((m) => m.id === id)!;

describe('coropleta', () => {
  it('ofrece las tres métricas, con unidades y sin la palabra «positivas»', () => {
    expect(METRICAS.map((m) => m.nombre)).toEqual(['Focos por km²', 'Huevos totales', 'Ovitrampas con focos']);
    expect(METRICAS.every((m) => m.unidad)).toBe(true);
  });

  it('cuatro intervalos iguales desde 0 hasta el máximo', () => {
    const c = clases([0, 50, 100, 200], metrica('huevos'));
    expect(c.map((x) => x.etiqueta)).toEqual(['0–50', '51–100', '101–150', '151–200']);
    expect([0, 50, 51, 200].map((v) => claseDe(v, c))).toEqual([0, 0, 1, 3]);
  });

  it('con decimales cada tramo incluye su límite superior', () => {
    const c = clases([0.5, 2], metrica('focos_por_km2'));
    expect(c.map((x) => x.etiqueta)).toEqual(['0–0,5', '0,5–1', '1–1,5', '1,5–2']);
    expect(claseDe(0.5, c)).toBe(0);
    expect(claseDe(0.51, c)).toBe(1);
  });

  it('los tramos son números redondos aunque el máximo no lo sea', () => {
    expect(clases([2.94], metrica('focos_por_km2')).map((x) => x.etiqueta)).toEqual(['0–1', '1–2', '2–3']);
    expect(clases([183], metrica('huevos')).map((x) => x.etiqueta)).toEqual(['0–50', '51–100', '101–150', '151–200']);
    expect(clases([9], metrica('huevos')).map((x) => x.etiqueta)).toEqual(['0–5', '6–10']);
  });

  it('con pocos valores enteros no repite intervalos', () => {
    const c = clases([0, 1, 2], metrica('ovitrampas_con_focos'));
    expect(c.map((x) => x.etiqueta)).toEqual(['0–1', '2']);
  });

  it('todo en cero es una sola clase', () => {
    expect(clases([0, 0], metrica('huevos')).map((x) => x.etiqueta)).toEqual(['0']);
    expect(formatear(1234.5)).toBe('1234,5');
  });
});
