import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { Frescura, fechaCorta } from './frescura';

describe('Frescura', () => {
  beforeEach(async () => {
    await Preferences.remove({ key: 'dato-fecha' });
  });

  it('recuerda cuándo se bajó el último dato, también al reiniciar', async () => {
    const f = TestBed.inject(Frescura);
    expect(f.fecha()).toBeNull();
    await f.marcar(new Date(2026, 11, 20, 14, 5));
    TestBed.resetTestingModule();
    const otra = TestBed.inject(Frescura);
    await otra.cargar();
    expect(otra.fecha()?.getTime()).toBe(new Date(2026, 11, 20, 14, 5).getTime());
  });

  it('una fecha dañada se ignora', async () => {
    await Preferences.set({ key: 'dato-fecha', value: 'ayer' });
    const f = TestBed.inject(Frescura);
    await f.cargar();
    expect(f.fecha()).toBeNull();
  });

  it('se escribe como día/mes y hora', () => {
    expect(fechaCorta(new Date(2026, 11, 20, 14, 5))).toMatch(/^20\/12,? 14:05$/);
  });
});
