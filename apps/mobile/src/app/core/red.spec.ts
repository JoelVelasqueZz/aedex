import { TestBed } from '@angular/core/testing';
import { Demo } from './demo';
import { Red } from './red';

describe('Red', () => {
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
});
