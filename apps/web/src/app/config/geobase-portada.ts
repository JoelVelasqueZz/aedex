// Copia fija de la geobase SIMULADA (services/inspection-service/src/geolab/datos.ts) para la
// portada del login, donde todavía no hay sesión. test/portada.test.mjs comprueba que coincida.
export const BARRIOS_PORTADA: { nombre: string; ovitrampas: number; focos: number; anillo: [number, number][] }[] = [
  { nombre: 'Centro', ovitrampas: 7, focos: 5,
    anillo: [[-79.964, -3.2645], [-79.953, -3.265], [-79.9515, -3.258], [-79.9525, -3.252], [-79.9635, -3.2515], [-79.9655, -3.258], [-79.964, -3.2645]] },
  { nombre: 'La Providencia', ovitrampas: 5, focos: 2,
    anillo: [[-79.965, -3.2495], [-79.952, -3.25], [-79.9505, -3.244], [-79.956, -3.2395], [-79.9645, -3.2405], [-79.965, -3.2495]] },
  { nombre: 'Las Brisas', ovitrampas: 5, focos: 3,
    anillo: [[-79.9495, -3.2645], [-79.9385, -3.264], [-79.937, -3.256], [-79.94, -3.2495], [-79.949, -3.2505], [-79.95, -3.258], [-79.9495, -3.2645]] },
  { nombre: 'El Bosque', ovitrampas: 5, focos: 1,
    anillo: [[-79.966, -3.2775], [-79.952, -3.2785], [-79.95, -3.2715], [-79.9525, -3.2665], [-79.9645, -3.267], [-79.9675, -3.272], [-79.966, -3.2775]] },
  { nombre: 'Puerto Bolívar', ovitrampas: 3, focos: 1,
    anillo: [[-80.004, -3.271], [-79.9915, -3.272], [-79.9895, -3.263], [-79.993, -3.2565], [-80.0025, -3.2575], [-80.004, -3.271]] },
];
