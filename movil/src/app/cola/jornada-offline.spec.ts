import 'fake-indexeddb/auto';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ApiInspecciones } from './api-inspecciones';
import { ColaInspecciones, Pendiente } from './cola';
import { Sincronizador } from './sincronizador';

/**
 * Una jornada de campo sin señal: varias lecturas guardadas en el teléfono, la app se cierra y se
 * vuelve a abrir (misma base de datos del teléfono), y al volver la señal todo sale una sola vez.
 */
describe('jornada completa sin conexión', () => {
  const enviado: string[] = [];
  let sinRed = true;
  const enviar = vi.fn(async (p: Pendiente) => {
    if (sinRed) throw new HttpErrorResponse({ status: 0 });
    enviado.push(p.id);
  });

  const abrir = async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: ApiInspecciones, useValue: { enviar } }] });
    TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '7'));
    const sincronizador = TestBed.inject(Sincronizador);
    TestBed.tick();
    await sincronizador.enReposo();
    return { cola: TestBed.inject(ColaInspecciones), sincronizador };
  };

  const lectura = (n: number): Omit<Pendiente, 'estado' | 'intentos'> => ({
    id: `00000000-0000-4000-8000-00000000000${n}`,
    usuario: '7',
    nombre: `OV-0${n}`,
    creado: 1_700_000_000_000 + n * 60_000,
    datos: {
      id: `00000000-0000-4000-8000-00000000000${n}`,
      objeto_id: `o${n}`,
      canal: 'MANUAL',
      firma: 'f',
      timestamp: new Date(1_700_000_000_000 + n * 60_000).toISOString(),
      gps: { lat: -3.2581, lng: -79.9554 },
      formulario: { estado: 'CON_AGUA', huevos: n * 10 },
      capturada_offline: true,
    },
    foto: { bytes: new Uint8Array([0xff, 0xd8, 0xff]).buffer, tipo: 'image/jpeg' },
  });

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    enviado.length = 0;
    enviar.mockClear();
    sinRed = true;
  });
  afterEach(() => TestBed.inject(Sincronizador).detener());

  it('cinco lecturas sin red, la app se cierra y se abre, y al volver la señal salen una vez y en orden', async () => {
    let { cola, sincronizador } = await abrir();
    for (const n of [1, 2, 3, 4, 5]) {
      await cola.agregar(lectura(n));
      await sincronizador.sincronizar(); // cada lectura intenta salir y no hay red
      sincronizador.detener();
    }
    expect(await cola.listar()).toHaveLength(5);
    expect(enviado).toEqual([]);

    // «Se cierra la app»: se pierde todo lo de memoria; el teléfono conserva la base de datos
    sincronizador.detener();
    ({ cola, sincronizador } = await abrir());
    expect((await cola.listar()).map((p) => p.nombre)).toEqual(['OV-01', 'OV-02', 'OV-03', 'OV-04', 'OV-05']);
    expect(sincronizador.pendientes()).toBe(5);

    // Vuelve la señal y se dispara dos veces seguidas (red + botón): no se duplica nada
    sinRed = false;
    sincronizador.detener();
    await Promise.all([sincronizador.sincronizar(), sincronizador.sincronizar()]);
    await sincronizador.enReposo();

    expect(enviado).toEqual([1, 2, 3, 4, 5].map((n) => `00000000-0000-4000-8000-00000000000${n}`));
    expect(new Set(enviado).size).toBe(5);
    expect(await cola.listar()).toEqual([]);
    expect(sincronizador.pendientes()).toBe(0);
    expect((await cola.enviadas('7')).map((e) => e.nombre).sort()).toEqual(['OV-01', 'OV-02', 'OV-03', 'OV-04', 'OV-05']);
    // Un tercer disparo no reenvía lo ya enviado
    await sincronizador.sincronizar();
    expect(enviado).toHaveLength(5);
  });

  it('si la señal vuelve a medias, lo enviado no se repite y lo demás sigue en la cola', async () => {
    let { cola, sincronizador } = await abrir();
    for (const n of [1, 2, 3]) await cola.agregar(lectura(n));
    enviar.mockImplementationOnce(async (p) => void enviado.push(p.id)); // la primera sale
    sinRed = true; // y después se corta
    await sincronizador.sincronizar();
    sincronizador.detener();
    expect(enviado).toHaveLength(1);
    expect((await cola.listar()).map((p) => p.nombre)).toEqual(['OV-02', 'OV-03']);

    ({ cola, sincronizador } = await abrir());
    sinRed = false;
    await sincronizador.sincronizar();
    await sincronizador.enReposo();
    expect(enviado).toHaveLength(3);
    expect(new Set(enviado).size).toBe(3);
    expect(await cola.listar()).toEqual([]);
  });
});
