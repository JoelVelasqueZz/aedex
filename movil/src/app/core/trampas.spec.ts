import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { Preferences } from '@capacitor/preferences';
import { Demo } from './demo/demo';
import { Trampas } from './trampas';

it('para el historial conoce los nombres reales aunque esté activa la demostración', async () => {
  await Preferences.set({ key: 'ruta', value: JSON.stringify([{ objeto_id: 'real', nombre: 'OV-01' }]) });
  await Preferences.set({ key: 'ruta-demo', value: JSON.stringify([{ objeto_id: 'demo', nombre: 'OV-D01' }]) });
  TestBed.configureTestingModule({ providers: [provideHttpClient()] });
  TestBed.inject(Demo).datos.set(true);
  const nombres = (await TestBed.inject(Trampas).conocidas()).map((t) => t.nombre);
  expect(nombres.sort()).toEqual(['OV-01', 'OV-D01']);
});
