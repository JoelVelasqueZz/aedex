// Datos SIMULADOS y reproducibles: sin reloj y con un generador de semilla fija.
import { Punto } from '../dominio';
import { areaKm2, dentro } from './geometria';
import { Anillo, Datos, Foco, Ovitrampa, SOURCE, Vivienda } from './modelo';

interface BarrioSimulado {
  nombre: string;
  anillo: Anillo;
  viviendas: number;
  ovitrampas: number;
  focos: number;
}

/**
 * Polígonos aproximados de Machala dibujados a mano: NO son límites oficiales.
 * Van en sentido antihorario y separados entre sí para que ni siquiera se toquen.
 */
export const BARRIOS: BarrioSimulado[] = [
  {
    nombre: 'Centro (simulado)', viviendas: 90, ovitrampas: 7, focos: 5,
    anillo: [[-79.964, -3.2645], [-79.953, -3.265], [-79.9515, -3.258], [-79.9525, -3.252],
      [-79.9635, -3.2515], [-79.9655, -3.258], [-79.964, -3.2645]],
  },
  {
    nombre: 'La Providencia (simulado)', viviendas: 60, ovitrampas: 5, focos: 2,
    anillo: [[-79.965, -3.2495], [-79.952, -3.25], [-79.9505, -3.244], [-79.956, -3.2395],
      [-79.9645, -3.2405], [-79.965, -3.2495]],
  },
  {
    nombre: 'Las Brisas (simulado)', viviendas: 60, ovitrampas: 5, focos: 3,
    anillo: [[-79.9495, -3.2645], [-79.9385, -3.264], [-79.937, -3.256], [-79.94, -3.2495],
      [-79.949, -3.2505], [-79.95, -3.258], [-79.9495, -3.2645]],
  },
  {
    nombre: 'El Bosque (simulado)', viviendas: 55, ovitrampas: 5, focos: 1,
    anillo: [[-79.966, -3.2775], [-79.952, -3.2785], [-79.95, -3.2715], [-79.9525, -3.2665],
      [-79.9645, -3.267], [-79.9675, -3.272], [-79.966, -3.2775]],
  },
  {
    nombre: 'Puerto Bolívar (simulado)', viviendas: 35, ovitrampas: 3, focos: 1,
    anillo: [[-80.004, -3.271], [-79.9915, -3.272], [-79.9895, -3.263], [-79.993, -3.2565],
      [-80.0025, -3.2575], [-80.004, -3.271]],
  },
];

const INICIO_FOCOS = Date.parse('2026-11-02T13:00:00Z');

export function generarDatos(semilla = 42): Datos {
  // Park-Miller: el mismo generador que las evidencias de índices
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const id = (prefijo: string, n: number, ancho: number) => `${prefijo}-${String(n).padStart(ancho, '0')}`;

  const puntoEn = (anillo: Anillo): Punto => {
    const xs = anillo.map(([x]) => x);
    const ys = anillo.map(([, y]) => y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (;;) {
      const lng = Number((x0 + azar() * (x1 - x0)).toFixed(6));
      const lat = Number((y0 + azar() * (y1 - y0)).toFixed(6));
      if (dentro([lng, lat], anillo)) return { type: 'Point', coordinates: [lng, lat] };
    }
  };

  const viviendas: Vivienda[] = [];
  const ovitrampas: Ovitrampa[] = [];
  const focos: Foco[] = [];
  for (const b of BARRIOS) {
    for (let i = 0; i < b.viviendas; i++) {
      viviendas.push({ _id: id('viv', viviendas.length + 1, 3), ubicacion: puntoEn(b.anillo), source: SOURCE });
    }
    for (let i = 0; i < b.ovitrampas; i++) {
      const trampa = { _id: id('ovi', ovitrampas.length + 1, 2), ubicacion: puntoEn(b.anillo), source: SOURCE };
      ovitrampas.push(trampa);
      if (i >= b.focos) continue;
      focos.push({
        _id: id('foco', focos.length + 1, 2),
        ovitrampa_id: trampa._id,
        ubicacion: trampa.ubicacion,
        fecha: new Date(INICIO_FOCOS + Math.floor(azar() * 41) * 86_400_000),
        huevos: 1 + Math.floor(azar() * 120),
        source: SOURCE,
      });
    }
  }

  return {
    barrios: BARRIOS.map((b, i) => ({
      _id: id('barrio', i + 1, 2),
      nombre: b.nombre,
      geometria: { type: 'Polygon', coordinates: [b.anillo] },
      area_km2: Number(areaKm2(b.anillo).toFixed(6)),
      source: SOURCE,
    })),
    viviendas,
    ovitrampas,
    focos,
  };
}
