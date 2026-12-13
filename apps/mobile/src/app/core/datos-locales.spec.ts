import 'fake-indexeddb/auto';
import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones } from '../cola/cola';
import { DatosLocales } from './datos-locales';

describe('DatosLocales', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
  });

  it('borra la caché y las visitas, y deja la cola, la sesión y los ajustes', async () => {
    for (const key of ['ruta', 'ruta-demo', 'zonas', 'visitas:7', 'token', 'ajustes', 'demo']) {
      await Preferences.set({ key, value: '1' });
    }
    const cola = TestBed.inject(ColaInspecciones);
    await cola.agregar({
      id: 'a', usuario: '7', nombre: 'OV-01', creado: 1,
      datos: {
        id: 'a', objeto_id: 'o', canal: 'MANUAL', timestamp: '', gps: { lat: 0, lng: 0 },
        formulario: { estado: 'SECA', huevos: 0 }, capturada_offline: true,
      },
    });
    const datos = TestBed.inject(DatosLocales);
    expect(await datos.resumen()).toEqual({ sinEnviar: 1 });

    await datos.borrarCacheYEnviados();

    expect((await Preferences.keys()).keys.sort()).toEqual(['ajustes', 'demo', 'token']);
    expect(await datos.resumen()).toEqual({ sinEnviar: 1 });
  });
});
