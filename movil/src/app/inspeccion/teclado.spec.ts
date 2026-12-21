import { MAXIMO_HUEVOS, Tecla, teclear } from './teclado';

const pulsar = (inicial: number | null, ...teclas: Tecla[]) => teclas.reduce<number | null>((v, t) => teclear(v, t), inicial);

describe('teclado numérico del conteo', () => {
  it('forma el número dígito a dígito', () => {
    expect(pulsar(null, '1', '2', '3')).toBe(123);
    expect(pulsar(null, '0')).toBe(0);
    expect(pulsar(null, '0', '5')).toBe(5); // el cero inicial no se arrastra
    expect(pulsar(7, '0')).toBe(70);
  });

  it('borra de a un dígito y vuelve a «sin valor»', () => {
    expect(pulsar(123, 'borrar')).toBe(12);
    expect(pulsar(5, 'borrar')).toBeNull();
    expect(pulsar(null, 'borrar')).toBeNull();
    expect(pulsar(0, 'borrar')).toBeNull();
  });

  it('«C» limpia todo', () => {
    expect(pulsar(98765, 'limpiar')).toBeNull();
  });

  it('no pasa del máximo que admite el servidor', () => {
    expect(MAXIMO_HUEVOS).toBe(100_000);
    expect(pulsar(10_000, '0')).toBe(100_000);
    expect(pulsar(100_000, '0')).toBe(100_000);
    expect(pulsar(99_999, '9')).toBe(99_999);
    expect(pulsar(100_000, "borrar", "1")).toBe(10_000);
  });
});
