import 'fake-indexeddb/auto';
import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones } from '../cola/cola';
import { almacenSeguro } from './almacen-seguro';
import { DatosLocales } from './datos-locales';

describe('DatosLocales', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
  });

  it('borra la caché y las visitas, y deja la cola, la sesión y los ajustes', async () => {
    for (const key of ['ruta', 'ruta-demo', 'zonas', 'visitas:7', 'asignadas:7', 'ajustes', 'demo']) {
      await Preferences.set({ key, value: '1' });
    }
    // El token ya no está en Preferences: vive en el almacén seguro
    await almacenSeguro.guardar('token', 'jwt-de-prueba');
    const cola = TestBed.inject(ColaInspecciones);
    await cola.agregar({
      id: 'a', usuario: '7', nombre: 'OV-01', creado: 1,
      datos: {
        id: 'a', objeto_id: 'o', canal: 'MANUAL', timestamp: '', gps: { lat: 0, lng: 0 },
        formulario: { estado: 'SECA', huevos: 0 }, capturada_offline: true,
      },
    });
    await cola.registrarEnviada({ id: 'e', usuario: '7', nombre: 'OV-01', enviado: 1 });
    await cola.guardarBorrador({ usuario: '7', objetoId: 'o', nombre: 'OV-01', actualizado: 1, canal: 'MANUAL', huevos: 2, observaciones: '', fotos: [] });
    const datos = TestBed.inject(DatosLocales);
    expect(await datos.resumen()).toEqual({ sinEnviar: 1 });

    await datos.borrarCacheYEnviados();

    expect((await Preferences.keys()).keys.sort()).toEqual(['ajustes', 'demo']);
    expect(await almacenSeguro.leer('token')).toBe('jwt-de-prueba');
    expect(await datos.resumen()).toEqual({ sinEnviar: 1 });
    // Lo enviado se borra; el borrador es trabajo sin terminar y se queda
    expect(await cola.enviadas('7')).toEqual([]);
    expect(await cola.borradores('7')).toHaveLength(1);
  });
});
