import { describe, expect, it } from 'vitest';
import { Calidad, NIVELES, porSoftware } from './calidad';

const mover = (c: Calidad, ms: number, cuadros: number) => {
  for (let i = 0; i < cuadros; i++) c.anotar(ms);
  return c.nivel;
};

describe('calidad del relieve en movimiento', () => {
  it('con un equipo que llega a 60 cuadros por segundo no baja nada', () => {
    expect(mover(new Calidad(), 16.7, 600)).toBe(0);
    expect(mover(new Calidad(), 6.9, 600)).toBe(0);
  });

  it('a 48 cuadros por segundo baja poco a poco, sin llegar al mínimo', () => {
    const c = new Calidad();
    expect(mover(c, 20.8, 20)).toBe(1);
    expect(mover(c, 20.8, 600)).toBe(NIVELES.length - 2);
  });

  it('sin tarjeta gráfica (220 ms por cuadro, como en Edge) llega al mínimo en menos de dos segundos', () => {
    const c = new Calidad();
    let ms = 0;
    while (c.nivel < NIVELES.length - 1 && ms < 5000) {
      c.anotar(220);
      ms += 220;
    }
    expect(ms).toBeLessThan(2000);
  });

  it('un tirón suelto o volver de otra pestaña no cuentan', () => {
    const c = new Calidad();
    c.anotar(300);
    expect(mover(c, 16.7, 60)).toBe(0);
    expect(mover(c, 4000, 40)).toBe(0);
  });

  it('se da por agotada tras unos segundos lentos ya en el mínimo, no antes', () => {
    const c = new Calidad(NIVELES.length - 1);
    mover(c, 41, 40);
    expect(c.agotada).toBe(false);
    mover(c, 41, 40);
    expect(c.agotada).toBe(true);
    // Con detalle todavía por quitar, o si el equipo llega, nunca
    const medio = new Calidad(0);
    mover(medio, 25, 2000);
    expect(medio.agotada).toBe(false);
    const agil = new Calidad(NIVELES.length - 1);
    mover(agil, 16.7, 2000);
    expect(agil.agotada).toBe(false);
  });

  it('en «Alta calidad» no baja ni se queja, por lento que vaya', () => {
    const c = new Calidad(0, true);
    expect(mover(c, 220, 200)).toBe(0);
    expect(c.agotada).toBe(false);
  });

  it('cada nivel cuesta menos que el anterior', () => {
    for (let i = 1; i < NIVELES.length; i++) {
      expect(NIVELES[i].nitidez).toBeLessThan(NIVELES[i - 1].nitidez);
      expect(NIVELES[i].pasosSombra).toBeLessThan(NIVELES[i - 1].pasosSombra);
      expect(NIVELES[i].malla).toBeGreaterThanOrEqual(NIVELES[i - 1].malla);
    }
  });

  it('reconoce los dibujantes por software de Edge y Chrome', () => {
    expect(porSoftware('ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(true);
    expect(porSoftware('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe(true);
    expect(porSoftware('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
    expect(porSoftware('ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
  });
});
