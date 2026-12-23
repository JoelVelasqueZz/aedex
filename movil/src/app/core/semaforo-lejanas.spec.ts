import { estimacionVencida, interpretarSemaforo, textoLejania, textoRango, textosRazones } from './semaforo';

// Cifras SIMULADAS: últimos casos publicados la semana 49 de 2026 (6 de diciembre)
const SEMANAS = [
  { anio: 2026, semana: 52, inferior: 80, superior: 180 }, { anio: 2027, semana: 1, inferior: 90, superior: 190 },
  { anio: 2027, semana: 2, inferior: 100, superior: 200 }, { anio: 2027, semana: 3, inferior: 110, superior: 210 },
];
const AVISO = 'Esta estimación es menos segura: está lejos del último dato del Ministerio.';
const lectura = (pronostico: object[]) =>
  interpretarSemaforo({
    nivel: 'ROJO', anio: 2026, semana: 49, fechaInicio: '2026-12-06', preliminar: true, casos: 106,
    razones: [{ codigo: 'TENDENCIA', tendencia: 'SUBE', promedioReciente: 41, promedioPrevisto: 150 }],
    pronostico, datosHasta: { anio: 2026, semana: 49, fechaInicio: '2026-12-06' },
  })!;

describe('semanas lejanas y pocas semanas por delante', () => {
  const [enero11, enero20] = [new Date(2027, 0, 11), new Date(2027, 0, 20)];

  it('las semanas 1 a 3 son menos seguras; la 52 todavía no', () => {
    const s = lectura(SEMANAS);
    expect(s.semanasLejanas).toEqual([1, 2, 3]);
    expect(textoLejania(s)).toBe(AVISO);
    expect(textoLejania(lectura(SEMANAS.slice(0, 1)))).toBe('');
  });

  it.each([1, 2, 3])('con %i semanas lejanas el aviso es el mismo, sin números de semana', (n) => {
    const s = lectura(SEMANAS.slice(-n));
    expect(s.semanasLejanas).toHaveLength(n);
    expect(textoLejania(s)).toBe(AVISO);
  });

  it('el 11 de enero quedan dos semanas y el rango es solo de esas', () => {
    const s = lectura(SEMANAS.slice(2));
    expect(estimacionVencida(s, enero11)).toBe(false);
    expect(textoRango(s)).toBe('Entre 100 y 210 casos por semana en la provincia.');
    expect(s.diasPrevistos).toBe('10 ene al 23 ene');
    expect(textosRazones(s, enero11)[0].texto).toBe('Se espera que los casos suban en las próximas semanas.');
  });

  it('el 20 de enero queda una semana y se dice en singular', () => {
    const s = lectura(SEMANAS.slice(3));
    expect(estimacionVencida(s, enero20)).toBe(false);
    expect(s.diasPrevistos).toBe('17 ene al 23 ene');
    expect(s.esperado).toBe(150);
    expect(textoLejania(s)).toBe(AVISO);
    expect(textosRazones(s, enero20)[0].texto).toBe('Se espera que los casos suban en la última semana estimada.');
  });
});
