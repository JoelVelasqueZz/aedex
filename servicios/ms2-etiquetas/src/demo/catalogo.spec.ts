import { CATALOGO } from './catalogo';
import { exigirPermiso } from './permiso';

const CANTONES_CON_DATOS = [
  'Machala', 'Huaquillas', 'Santa Rosa', 'Pasaje', 'El Guabo', 'Arenillas', 'Piñas', 'Portovelo', 'Zaruma',
  'Balsas', 'Marcabelí', 'Atahualpa', 'Chilla', 'Las Lajas',
];
const SIN_LECTURAS: string[] = [];

describe('catálogo de demostración', () => {
  const zonasDe = (canton: string) => CATALOGO.filter((z) => z.canton === canton);
  const puntos = CATALOGO.flatMap((z) => z.puntos);

  it('cubre los cantones acordados', () => {
    expect([...new Set(CATALOGO.map((z) => z.canton))].sort()).toEqual([...CANTONES_CON_DATOS, ...SIN_LECTURAS].sort());
    expect(CATALOGO).toHaveLength(37);
    expect(zonasDe('Machala')).toHaveLength(9);
    for (const [c, n] of [['Huaquillas', 5], ['Santa Rosa', 3], ['Pasaje', 2]] as const) expect(zonasDe(c)).toHaveLength(n);
    expect(puntos.length).toBeGreaterThanOrEqual(185);
    expect(puntos.length).toBeLessThanOrEqual(185);
  });

  it('todas las zonas se llaman «simulado» y usan ids propios', () => {
    for (const z of CATALOGO) {
      expect(z.id).toMatch(/^sim-[a-z0-9-]+$/);
      expect(z.nombre.endsWith(' (simulado)')).toBe(true);
      expect(z.anillo[0]).toEqual(z.anillo[z.anillo.length - 1]);
      expect(z.puntos.length).toBeGreaterThanOrEqual(2);
    }
    expect(new Set(CATALOGO.map((z) => z.id)).size).toBe(CATALOGO.length);
  });

  it('cada punto es un lugar público de OpenStreetMap dentro de El Oro, sin repetirse', () => {
    for (const p of puntos) {
      const [lng, lat] = p.coordenadas;
      expect(p.osm).toMatch(/^(node|way|relation)\/\d+$/);
      expect(lat).toBeGreaterThan(-3.95);
      expect(lat).toBeLessThan(-3.0);
      expect(lng).toBeGreaterThan(-80.45);
      expect(lng).toBeLessThan(-79.4);
    }
    expect(new Set(puntos.map((p) => p.coordenadas.join())).size).toBe(puntos.length);
  });

  it('la CLI no corre sin el permiso que pone el script', () => {
    expect(() => exigirPermiso({})).toThrow('scripts/datos-demo.ps1');
    expect(() => exigirPermiso({ DATOS_DEMO: 'si' })).not.toThrow();
  });
});
