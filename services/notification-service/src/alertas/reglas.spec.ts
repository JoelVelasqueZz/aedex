import { finDeReincidencia, leerEvento, reglaDe, semanaIso } from './reglas';

const umbrales = { media: 20, alta: 50 };
const campos = (extra: Record<string, string> = {}) => ({
  evento: 'inspection.created',
  inspeccion_id: '11111111-1111-4111-8111-111111111111',
  objeto_id: '22222222-2222-4222-8222-222222222222',
  zona_id: 'z-centro',
  tipo: 'OVITRAMPA',
  huevos: '37',
  timestamp: '2026-12-13T10:00:00.000Z',
  ...extra,
});

describe('leerEvento', () => {
  it('convierte los campos del stream', () => {
    expect(leerEvento(campos())).toEqual({
      inspeccion_id: '11111111-1111-4111-8111-111111111111',
      objeto_id: '22222222-2222-4222-8222-222222222222',
      zona_id: 'z-centro',
      tipo: 'OVITRAMPA',
      huevos: 37,
      ocurrida_en: new Date('2026-12-13T10:00:00.000Z'),
    });
  });

  it('ignora otros eventos', () => {
    expect(leerEvento(campos({ evento: 'otra.cosa' }))).toBeNull();
  });

  it.each([
    ['inspeccion_id', 'x'],
    ['objeto_id', ''],
    ['zona_id', ''],
    ['tipo', 'OTRO'],
    ['huevos', ''],
    ['huevos', '-1'],
    ['huevos', '2.5'],
    ['timestamp', 'ayer'],
  ])('rechaza %s = "%s"', (campo, valor) => {
    expect(() => leerEvento(campos({ [campo]: valor }))).toThrow(/inválido/);
  });
});

describe('reglaDe', () => {
  it.each([
    [1, 'BAJA'],
    [19, 'BAJA'],
    [20, 'MEDIA'],
    [49, 'MEDIA'],
    [50, 'ALTA'],
  ])('ovitrampa con %i huevos: %s', (huevos, severidad) => {
    expect(reglaDe({ tipo: 'OVITRAMPA', huevos }, umbrales)).toEqual({ regla: 'OVITRAMPA_POSITIVA', severidad });
  });

  it.each(['PUNTO_CRITICO', 'VIVIENDA'])('%s con huevos: criadero, severidad ALTA', (tipo) => {
    expect(reglaDe({ tipo, huevos: 1 }, umbrales)).toEqual({ regla: 'CRIADERO_CON_HUEVOS', severidad: 'ALTA' });
  });

  it('sin huevos no hay alerta', () => {
    expect(reglaDe({ tipo: 'OVITRAMPA', huevos: 0 }, umbrales)).toBeNull();
    expect(reglaDe({ tipo: 'VIVIENDA', huevos: 0 }, umbrales)).toBeNull();
  });
});

describe('semanaIso (UTC)', () => {
  it.each([
    ['2026-12-13T23:59:59Z', '2026-W50'], // domingo
    ['2026-12-14T00:00:00Z', '2026-W51'], // lunes
    ['2027-01-01T12:00:00Z', '2026-W53'],
    ['2025-12-29T12:00:00Z', '2026-W01'],
  ])('%s es %s', (fecha, semana) => {
    expect(semanaIso(new Date(fecha))).toBe(semana);
  });
});

describe('finDeReincidencia (ventana móvil de 7 días)', () => {
  const dia = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000);
  const p = (objeto_id: string, n: number) => ({ objeto_id, ocurrida_en: dia(n) });

  it('tres ovitrampas distintas dentro de 7 días', () => {
    const lista = [p('a', 0), p('b', 3), p('c', 6)];
    expect(finDeReincidencia(lista, dia(6), 3)).toEqual({ fin: dia(6), ovitrampas: 3 });
  });

  it('a 7 días exactos la primera ya no cuenta', () => {
    expect(finDeReincidencia([p('a', 0), p('b', 3), p('c', 7)], dia(7), 3)).toBeNull();
    expect(finDeReincidencia([p('a', 0), p('b', 4), p('c', 8)], dia(8), 3)).toBeNull();
  });

  it('la misma ovitrampa repetida cuenta una vez', () => {
    expect(finDeReincidencia([p('a', 0), p('a', 1), p('b', 2)], dia(2), 3)).toBeNull();
  });

  it('una inspección que llega tarde (sin señal) también completa la ventana', () => {
    const lista = [p('a', 0), p('b', 2), p('c', 4)];
    expect(finDeReincidencia(lista, dia(0), 3)).toEqual({ fin: dia(4), ovitrampas: 3 });
  });

  it('no usa ventanas que no contienen la inspección recibida', () => {
    const lista = [p('x', 0), p('a', 10), p('b', 11), p('c', 12)];
    expect(finDeReincidencia(lista, dia(0), 3)).toBeNull();
  });
});
