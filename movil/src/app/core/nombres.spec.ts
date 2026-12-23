import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { Nombres } from './nombres';
import { Simulado } from './simulado';

describe('nombre legible de una ovitrampa', () => {
  const CODIGO = 'SIM-MARCABELI-001';
  const guardar = (ruta: object[], zonas: object) =>
    Promise.all([Preferences.set({ key: 'ruta', value: JSON.stringify(ruta) }), Preferences.set({ key: 'zonas', value: JSON.stringify(zonas) })]);

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  it('dice el lugar y deja el código aparte, con lo guardado en el teléfono y sin pedir nada', async () => {
    await guardar([{ objeto_id: 'a', nombre: CODIGO, zona_id: 'z' }], { z: 'Marcabelí Centro (simulada)' });
    const rotular = await TestBed.inject(Nombres).leer();
    expect(rotular(CODIGO)).toEqual({ nombre: 'Marcabelí Centro, ovitrampa 1', codigo: CODIGO });
    TestBed.inject(HttpTestingController).verify();
  });

  it('las que solo tienen código OV se quedan igual', async () => {
    await guardar([{ objeto_id: 'b', nombre: 'OV-0014', zona_id: 'z' }], { z: 'Marcabelí Centro' });
    expect((await TestBed.inject(Nombres).leer())('OV-0014')).toEqual({ nombre: 'OV-0014', codigo: '' });
  });

  it('sin su zona o sin estar en la ruta muestra el código, nunca «Zona sin nombre»', async () => {
    await guardar([{ objeto_id: 'a', nombre: CODIGO, zona_id: 'otra' }], {});
    const rotular = await TestBed.inject(Nombres).leer();
    expect(rotular(CODIGO)).toEqual({ nombre: CODIGO, codigo: '' });
    expect(rotular('SIM-X-009')).toEqual({ nombre: 'SIM-X-009', codigo: '' });
  });

  it('sin la etiqueta de simulado tampoco enseña el prefijo', async () => {
    await guardar([{ objeto_id: 'a', nombre: CODIGO, zona_id: 'z' }], { z: 'Marcabelí Centro' });
    TestBed.inject(Simulado).usar(false);
    expect((await TestBed.inject(Nombres).leer())(CODIGO).codigo).toBe('MARCABELI-001');
  });
});
