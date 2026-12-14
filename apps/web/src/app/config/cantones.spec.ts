import { CANTONES } from './cantones';

describe('cantones', () => {
  it('solo Machala tiene datos y va primero', () => {
    expect(CANTONES[0]).toMatchObject({ id: 'machala', conDatos: true });
    expect(CANTONES.filter((c) => c.conDatos)).toHaveLength(1);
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
