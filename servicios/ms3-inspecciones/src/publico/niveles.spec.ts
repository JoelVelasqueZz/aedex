import { MINIMO_LEIDAS, nivelDe, publicar } from './niveles';

const c = (leidas: number, positivas: number) => ({ ovitrampas: 9, leidas, positivas, inspecciones: 77, huevos: 999 });

describe('niveles públicos', () => {
  it.each([
    [0, 0, 'sin'], [8, 0, '0'], [8, 1, '1'], [8, 2, '1'], [8, 3, '2'], [8, 4, '2'], [8, 5, '3'], [8, 8, '3'],
  ])('de %i leídas, %i con huevos: nivel %s (la escala del panel)', (leidas, positivas, nivel) => {
    expect(nivelDe(leidas, positivas)).toBe(nivel);
  });

  const resumen = {
    cantones: [{ canton: 'Zaruma', ...c(9, 5) }, { canton: 'Chilla', ...c(0, 0) }],
    parroquias: [
      { codigo: '071350', canton: 'Zaruma', ...c(5, 1) },
      { codigo: '071351', canton: 'Zaruma', ...c(4, 4) },
      { codigo: '070950', canton: 'Chilla', ...c(0, 0) },
    ],
  };
  const nombres = new Map([['071350', 'Zaruma'], ['071351', 'Abañín'], ['070950', 'Chilla']]);

  it('oculta la parroquia con menos del mínimo igual que la que no tiene lecturas; con el mínimo justo se ve', () => {
    expect(MINIMO_LEIDAS).toBe(5);
    expect(publicar(resumen, nombres).parroquias.map((p) => [p.nombre, p.nivel])).toEqual([['Zaruma', '1'], ['Abañín', 'sin'], ['Chilla', 'sin']]);
  });

  it('el cantón suma todas sus parroquias, también las ocultas', () => {
    expect(publicar(resumen, nombres).cantones).toEqual([{ canton: 'Zaruma', nivel: '3' }, { canton: 'Chilla', nivel: 'sin' }]);
  });

  it('no sale ninguna cifra', () => {
    const salida = publicar(resumen, nombres);
    expect(Object.keys(salida.parroquias[0]).sort()).toEqual(['canton', 'codigo', 'nivel', 'nombre']);
    expect(JSON.stringify(salida)).not.toMatch(/999|77|leidas|positivas|huevos|inspecciones/);
  });
});
