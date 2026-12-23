import { Agua } from './agua';

const correr = (a: Agua, segundos: number) => {
  for (let t = 0; t < segundos; t += 1 / 60) a.avanzar(1 / 60);
};

describe('el agua del tanque', () => {
  it('sube hasta su nivel y se queda quieta: no se mueve sin parar', () => {
    const a = new Agua(0);
    a.llenarHasta(0.74);
    expect(a.quieta).toBe(false);
    correr(a, 8);
    expect(a.nivel).toBeCloseTo(0.74, 2);
    expect(a.quieta).toBe(true);
  });

  it('un toque hace ondas que se apagan, sin cambiar el nivel ni el volumen', () => {
    const a = new Agua(0.5);
    a.golpear(0.3);
    a.avanzar(1 / 60);
    expect(a.quieta).toBe(false);
    expect(Math.max(...a.alturas.map(Math.abs))).toBeGreaterThan(0.001);
    expect(a.alturas.reduce((s, x) => s + x, 0)).toBeCloseTo(0, 3);
    correr(a, 8);
    expect(a.nivel).toBeCloseTo(0.5, 5);
    expect(a.quieta).toBe(true);
  });

  it('al inclinar el teléfono la superficie se inclina, pero con un tope para no parecer otro nivel', () => {
    const a = new Agua(0.5);
    a.inclinar(80);
    correr(a, 9);
    expect(a.en(1)).toBeGreaterThan(0.05);
    expect(a.en(1)).toBeLessThan(0.09);
    expect(a.en(0)).toBeCloseTo(-a.en(1), 3);
    expect(a.quieta).toBe(true);
  });

  it('con «Reducir animaciones» llega a su nivel sin moverse', () => {
    const a = new Agua(0);
    a.llenarHasta(0.92, true);
    expect(a.nivel).toBe(0.92);
    expect(a.quieta).toBe(true);
  });

  it('nunca se dispara, aunque la golpeen muchas veces o el teléfono se atrase', () => {
    const a = new Agua(0.9);
    for (let i = 0; i < 60; i++) {
      a.golpear(Math.abs(Math.sin(i)), 1);
      a.avanzar(0.4);
    }
    expect(Math.max(...a.alturas.map(Math.abs))).toBeLessThan(0.6);
    correr(a, 10);
    expect(a.quieta).toBe(true);
  });
});
