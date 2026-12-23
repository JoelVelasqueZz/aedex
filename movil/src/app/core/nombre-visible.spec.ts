import 'fake-indexeddb/auto';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Preferences } from '@capacitor/preferences';
import { Pendiente } from '../cola/cola';
import { PendientesPage } from '../cola/pendientes.page';
import { Sincronizador } from '../cola/sincronizador';
import { provideHttpClient } from '@angular/common/http';
import { tokenDePrueba } from '../testing/testing';
import { Sesion } from './sesion';
import { nombreTrampa } from './trampas';

const ID = '7f3c9a52-1111-4222-8333-444455556666';
const instalacion = (nombre: string, objeto_id = ID): Pendiente => ({
  id: nombre, usuario: '7', nombre, creado: 1, estado: 'pendiente', intentos: 0,
  datos: { id: nombre, objeto_id, firma: 'x', gps: { lat: -3.2, lng: -79.9, precision: 5 }, capturado_en: '2026-12-22T10:00:00Z', capturado_offline: true },
});

describe('una ovitrampa nunca se nombra con su código interno', () => {
  it('sin nombre conocido dice «Ovitrampa nueva»', () => {
    expect(nombreTrampa({ objeto_id: ID })).toBe('Ovitrampa nueva');
    expect(nombreTrampa({ objeto_id: ID, nombre: 'OV-0007' })).toBe('OV-0007');
  });

  it('en la cola se ve OV-0007 aunque se guardara sin saber el nombre, y lo guardado no se toca', async () => {
    localStorage.clear();
    await Preferences.set({ key: 'ruta', value: JSON.stringify([{ objeto_id: ID, nombre: 'OV-0007' }]) });
    const lista = [
      instalacion('Instalación de Trampa 7f3c9a52'),
      instalacion('Instalación de Trampa 99999999', '99999999-1111-4222-8333-444455556666'),
      instalacion('Instalación de OV-0012', '22222222-1111-4222-8333-444455556666'),
    ];
    const guardado = JSON.stringify(lista);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideHttpClient(),
        {
          provide: Sincronizador,
          useValue: {
            pendientes: signal(3), rechazadas: signal(0), enviando: signal(false), ultimoEnvio: signal(null), fallo: signal(null),
            propias: async () => lista, esperaRol: () => false,
          },
        },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba());
    const f = TestBed.createComponent(PendientesPage);
    await f.componentInstance.ionViewWillEnter();
    await f.whenStable();
    const texto = (f.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(texto).toContain('OV-0007');
    expect(texto).toContain('OV-0012');
    expect(texto).toMatch(/ovitrampa nueva/i);
    expect(texto).not.toMatch(/7f3c9a52|99999999/);
    expect(JSON.stringify(lista)).toBe(guardado);
  });
});
