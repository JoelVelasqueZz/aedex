import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { LimitePrecision, PRECISION_POR_DEFECTO_M, metrosTexto } from './precision';

describe('límite de precisión para instalar', () => {
  beforeEach(() => localStorage.clear());
  const abrir = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(LimitePrecision);
  };

  it('usa 15 m si nunca recibió uno', async () => {
    expect(PRECISION_POR_DEFECTO_M).toBe(15);
    expect(await abrir().leer()).toBe(15);
  });

  it('recuerda el último que mandó el servidor, también tras cerrar la app', async () => {
    await abrir().recordar(12.5);
    expect(await abrir().leer()).toBe(12.5);
    await abrir().recordar(20);
    expect(await abrir().leer()).toBe(20);
  });

  it.each([0, -3, NaN, Infinity, '12', null, undefined])('ignora %s y conserva el anterior', async (valor) => {
    await abrir().recordar(10);
    await abrir().recordar(valor);
    expect(await abrir().leer()).toBe(10);
  });

  it('lo guardado dañado vale como si no hubiera', async () => {
    await Preferences.set({ key: 'precision-max-m', value: 'roto' });
    expect(await abrir().leer()).toBe(15);
  });

  it('escribe los metros sin esconder el exceso', () => {
    expect([22, 15.2, 9].map(metrosTexto)).toEqual(['22 m', '15,2 m', '9 m']);
  });
});
