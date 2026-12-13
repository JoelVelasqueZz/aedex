import { BARRIOS, generarDatos } from './datos';
import { areaKm2, dentro, seTraslapan } from './geometria';
import { Anillo } from './modelo';

const rectangulo = (lng: number, lat: number, lado: number): Anillo => [
  [lng, lat], [lng + lado, lat], [lng + lado, lat + lado], [lng, lat + lado], [lng, lat],
];

/** Área con signo (positiva = antihorario, como pide RFC 7946). */
const orientacion = (a: Anillo) =>
  a.slice(0, -1).reduce((s, [x, y], i) => s + (x * a[i + 1][1] - a[i + 1][0] * y), 0);

describe('geometría', () => {
  it('areaKm2 de un rectángulo de 0,01° cerca de Machala', () => {
    // lado = 6 378 100 · π/180 · 0,01 = 1113,19 m; a lo ancho se multiplica por cos(3,265°)
    expect(areaKm2(rectangulo(-79.96, -3.27, 0.01))).toBeCloseTo(1.2372, 3);
  });

  it('seTraslapan detecta cruce, contención y contacto, no la separación', () => {
    const a = rectangulo(0, 0, 1);
    expect(seTraslapan(a, rectangulo(0.5, 0.5, 1))).toBe(true);
    expect(seTraslapan(a, rectangulo(0.25, 0.25, 0.5))).toBe(true);
    expect(seTraslapan(rectangulo(0.25, 0.25, 0.5), a)).toBe(true);
    expect(seTraslapan(a, rectangulo(1, 0, 1))).toBe(true);
    expect(seTraslapan(a, rectangulo(1.1, 0, 1))).toBe(false);
  });
});

describe('datos simulados', () => {
  const datos = generarDatos();
  const puntos = [...datos.viviendas, ...datos.ovitrampas, ...datos.focos];

  it('tiene 5 barrios, 300 viviendas, 25 ovitrampas y 12 focos', () => {
    expect([datos.barrios.length, datos.viviendas.length, datos.ovitrampas.length, datos.focos.length])
      .toEqual([5, 300, 25, 12]);
  });

  it('es reproducible con la misma semilla y cambia con otra', () => {
    expect(generarDatos()).toEqual(datos);
    expect(generarDatos(7).viviendas).not.toEqual(datos.viviendas);
  });

  it('todo va marcado como SIMULADO y con _id único', () => {
    const todos = [...datos.barrios, ...puntos];
    expect(todos.every((d) => d.source === 'SIMULADO')).toBe(true);
    expect(new Set(todos.map((d) => d._id)).size).toBe(todos.length);
  });

  it('los anillos están cerrados, en sentido antihorario y sin traslapes', () => {
    for (const { anillo } of BARRIOS) {
      expect(anillo[0]).toEqual(anillo[anillo.length - 1]);
      expect(orientacion(anillo)).toBeGreaterThan(0);
    }
    BARRIOS.forEach((a, i) =>
      BARRIOS.slice(i + 1).forEach((b) => expect([a.nombre, b.nombre, seTraslapan(a.anillo, b.anillo)]).toEqual([a.nombre, b.nombre, false])),
    );
  });

  it('cada vivienda, ovitrampa y foco cae en exactamente un barrio', () => {
    for (const p of puntos) {
      expect([p._id, BARRIOS.filter((b) => dentro(p.ubicacion.coordinates, b.anillo)).length]).toEqual([p._id, 1]);
    }
  });

  it('cada foco es una ovitrampa positiva con fecha y huevos', () => {
    expect(new Set(datos.focos.map((f) => f.ovitrampa_id)).size).toBe(12);
    for (const f of datos.focos) {
      expect(f.ubicacion).toEqual(datos.ovitrampas.find((o) => o._id === f.ovitrampa_id)!.ubicacion);
      expect(Number.isInteger(f.huevos) && f.huevos > 0).toBe(true);
      expect(f.fecha).toBeInstanceOf(Date);
    }
  });

  it('cada barrio guarda su area_km2', () => {
    datos.barrios.forEach((b) => expect(b.area_km2).toBeCloseTo(areaKm2(b.geometria.coordinates[0]), 4));
  });
});
