import 'fake-indexeddb/auto';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ApiInspecciones } from './api-inspecciones';
import { ColaInspecciones, Pendiente } from './cola';
import { Sincronizador } from './sincronizador';

/** Lo mismo que `navigator.locks` para un solo nombre: cada petición espera a la anterior. */
function candados(): LockManager {
  let fila: Promise<unknown> = Promise.resolve();
  return {
    request: (_nombre: string, hacer: () => Promise<unknown>) => {
      const turno = fila.then(() => hacer());
      fila = turno.catch(() => undefined);
      return turno;
    },
  } as unknown as LockManager;
}

const reporte = (id: string): Omit<Pendiente, 'estado' | 'intentos'> => ({
  id, usuario: '7', nombre: 'Llanta', creado: Date.now(),
  datos: { id, tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 } },
});

describe('cola en el navegador', () => {
  let cola: ColaInspecciones;
  let una: Sincronizador;
  let otra: Sincronizador;
  let enviar: ReturnType<typeof vi.fn<(p: Pendiente) => Promise<void>>>;

  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    Object.defineProperty(navigator, 'locks', { configurable: true, value: candados() });
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist: vi.fn(async () => true) } });
    enviar = vi.fn(async () => undefined);
    TestBed.configureTestingModule({ providers: [{ provide: ApiInspecciones, useValue: { enviar } }] });
    TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '7'));
    cola = TestBed.inject(ColaInspecciones);
    // Dos pestañas: cada una con su sincronizador sobre la misma base
    una = TestBed.inject(Sincronizador);
    otra = TestBed.runInInjectionContext(() => new Sincronizador());
    TestBed.tick();
    await Promise.all([una.enReposo(), otra.enReposo()]);
  });
  afterEach(() => {
    una.detener();
    otra.detener();
    Reflect.deleteProperty(navigator, 'locks');
    Reflect.deleteProperty(navigator, 'storage');
  });

  it('dos pestañas que sincronizan a la vez envían cada registro una sola vez', async () => {
    await cola.agregar(reporte('r1'));
    await cola.agregar(reporte('r2'));
    await Promise.all([una.sincronizar(), otra.sincronizar()]);
    expect(enviar.mock.calls.map(([p]) => p.id)).toEqual(['r1', 'r2']);
    expect(await cola.listar()).toEqual([]);
  });

  it.each([
    ['un fallo de red', new HttpErrorResponse({ status: 0 })],
    ['un rechazo', new HttpErrorResponse({ status: 400, error: { message: 'mal' } })],
  ])('%s no devuelve a la cola lo que ya salió por otro lado', async (_caso, fallo) => {
    enviar.mockImplementation(async (p) => {
      await cola.quitar(p.id);
      throw fallo;
    });
    await cola.agregar(reporte('r1'));
    await una.sincronizar();
    expect(await cola.listar()).toEqual([]);
  });

  it('editar en una pestaña espera a que la otra termine de enviar', async () => {
    let soltar!: () => void;
    let empezo!: () => void;
    const enviando = new Promise<void>((r) => (empezo = r));
    enviar.mockImplementation(() => {
      empezo();
      return new Promise<void>((r) => (soltar = r));
    });
    await cola.agregar(reporte('r1'));
    const envio = una.sincronizar();
    await enviando;
    const edicion = otra.editar('r1', { nombre: 'Otro', datos: reporte('r1').datos });
    soltar();
    await envio;
    // Ya no está en la cola: el cambio se hará en el servidor
    expect(await edicion).toBe(false);
    expect(await cola.listar()).toEqual([]);
  });

  it('reintentar algo que ya no está no lo crea', async () => {
    expect(await cola.actualizar('no-existe', { estado: 'pendiente' })).toBe(false);
    expect(await cola.listar()).toEqual([]);
  });

  it('pide almacenamiento persistente al guardar un registro', async () => {
    await cola.agregar(reporte('r1'));
    expect(navigator.storage.persist).toHaveBeenCalled();
  });

  it('si iOS cerró la base en segundo plano, la vuelve a abrir', async () => {
    await cola.agregar(reporte('r1'));
    (await (cola as unknown as { conexion: Promise<{ close(): void }> }).conexion).close();
    expect((await cola.listar()).map((p) => p.id)).toEqual(['r1']);
  });
});

describe('cola guardada por la versión publicada', () => {
  it('se conserva: la base sigue siendo la versión 2 con los mismos almacenes', async () => {
    globalThis.indexedDB = new IDBFactory();
    const previa = await openDB('vectortrack', 2, {
      upgrade: (db) => {
        db.createObjectStore('pendientes', { keyPath: 'id' });
        db.createObjectStore('borradores', { keyPath: ['usuario', 'objetoId'] });
        db.createObjectStore('enviadas', { keyPath: 'id' });
      },
    });
    await previa.put('pendientes', { ...reporte('viejo'), estado: 'pendiente', intentos: 2 });
    previa.close();
    const cola = TestBed.inject(ColaInspecciones);
    expect((await cola.listar()).map((p) => [p.id, p.intentos])).toEqual([['viejo', 2]]);
    const despues = await openDB('vectortrack');
    expect(despues.version).toBe(2);
    despues.close();
  });
});
