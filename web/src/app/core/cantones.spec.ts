import { CANTONES } from './cantones';

describe('cantones', () => {
  it('toda la provincia va primero y se sabe qué cantones tienen datos', () => {
    expect(CANTONES[0]).toMatchObject({ id: 'el-oro', nombre: 'El Oro (provincia)', conDatos: true });
    expect(CANTONES.filter((c) => c.conDatos).map((c) => c.nombre)).toEqual([
      'El Oro (provincia)', 'Machala', 'Huaquillas', 'Santa Rosa', 'Arenillas', 'Pasaje', 'El Guabo', 'Piñas',
      'Zaruma', 'Portovelo', 'Balsas', 'Marcabelí', 'Atahualpa', 'Chilla', 'Las Lajas',
    ]);
    expect(CANTONES.filter((c) => !c.conDatos).map((c) => c.nombre)).toEqual([]);
  });

  it('todos caen dentro de la provincia y tienen id único', () => {
    for (const { centro: [lat, lng] } of CANTONES) {
      expect(lat).toBeGreaterThan(-3.9);
      expect(lat).toBeLessThan(-3.0);
      expect(lng).toBeGreaterThan(-80.45);
      expect(lng).toBeLessThan(-79.4);
    }
    expect(new Set(CANTONES.map((c) => c.id)).size).toBe(CANTONES.length);
    expect(CANTONES.map((c) => c.nombre)).toEqual(expect.arrayContaining(['Huaquillas', 'Santa Rosa', 'Arenillas']));
  });
});
