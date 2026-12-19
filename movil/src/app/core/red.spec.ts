import { TestBed } from '@angular/core/testing';
import { Ajustes } from './ajustes';
import { Demo } from './demo/demo';
import { Red, esperaWifi } from './red';

describe('Red', () => {
  beforeEach(() => localStorage.clear());

  it('simular sin señal desconecta la app y al apagarlo vuelve', async () => {
    const red = TestBed.inject(Red);
    const demo = TestBed.inject(Demo);
    expect(await red.comprobar()).toBe(true);
    await demo.poner('sinSenal', true);
    expect(red.conectado()).toBe(false);
    expect(await red.comprobar()).toBe(false);
    await demo.poner('sinSenal', false);
    expect(red.conectado()).toBe(true);
  });

  it('«Solo Wi-Fi» retiene el envío con datos móviles, en el teléfono', async () => {
    const red = TestBed.inject(Red);
    red.nativo = true;
    red.leerRed = async () => ({ connected: true, connectionType: 'cellular' });
    expect(await red.retieneEnvio()).toBe(false);
    await TestBed.inject(Ajustes).poner('envio', 'wifi');
    expect(await red.retieneEnvio()).toBe(true);
    red.leerRed = async () => ({ connected: true, connectionType: 'wifi' });
    expect(await red.retieneEnvio()).toBe(false);
  });
});

describe('esperaWifi', () => {
  const base = { nativo: true, conectado: true, envio: 'wifi', tipo: 'cellular' } as const;
  it('solo con el ajuste, en el teléfono, con señal y sin Wi-Fi', () => {
    expect(esperaWifi(base)).toBe(true);
    expect(esperaWifi({ ...base, nativo: false })).toBe(false); // en el navegador se ignora
    expect(esperaWifi({ ...base, envio: 'todas' })).toBe(false);
    expect(esperaWifi({ ...base, tipo: 'wifi' })).toBe(false);
    expect(esperaWifi({ ...base, conectado: false })).toBe(false); // eso es «sin señal»
  });
});
