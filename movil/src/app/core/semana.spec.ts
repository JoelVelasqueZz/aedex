import { diasDeSemana, semanaDe } from './semana';

describe('semanaDe (semana epidemiológica, domingo a sábado)', () => {
  it('coincide con las fechas de inicio que publica epi-service', () => {
    expect(semanaDe(new Date(2026, 10, 8))).toBe('2026-45'); // domingo 8/11
    expect(semanaDe(new Date(2026, 10, 14))).toBe('2026-45'); // sábado de esa semana
    expect(semanaDe(new Date(2026, 10, 29))).toBe('2026-48');
    expect(semanaDe(new Date(2026, 11, 20))).toBe('2026-51');
  });

  it('el cambio de año sigue la regla de los cuatro días', () => {
    expect(semanaDe(new Date(2026, 0, 3))).toBe('2025-53'); // solo 3 días de enero en esa semana
    expect(semanaDe(new Date(2026, 0, 4))).toBe('2026-01');
    expect(semanaDe(new Date(2026, 11, 27))).toBe('2026-52');
  });

  it('mueve la fecha en semanas', () => {
    expect(semanaDe(new Date(2026, 11, 20), -1)).toBe('2026-50');
    expect(semanaDe(new Date(2026, 11, 20), -8)).toBe('2026-43');
    expect(semanaDe(new Date(2026, 11, 20), 2)).toBe('2027-01');
  });
});

describe('diasDeSemana', () => {
  it('dice de qué domingo a qué sábado va, sin repetir el mes', () => {
    expect(diasDeSemana(2026, 45)).toBe('8 al 14 nov');
    expect(diasDeSemana(2026, 48)).toBe('29 nov al 5 dic');
    expect(diasDeSemana(2026, 1)).toBe('4 al 10 ene');
  });
});
