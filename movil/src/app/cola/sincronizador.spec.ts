import 'fake-indexeddb/auto';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { Ajustes } from '../core/ajustes';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ApiInspecciones } from './api-inspecciones';
import { ColaInspecciones, Pendiente } from './cola';
import { Sincronizador } from './sincronizador';

describe('cola y sincronizador', () => {
  let cola: ColaInspecciones;
  let sincronizador: Sincronizador;
  let enviar: ReturnType<typeof vi.fn<(p: Pendiente) => Promise<void>>>;
  const error = (status: number, message = 'motivo') => new HttpErrorResponse({ status, error: { message } });

  const nueva = (id: string, usuario = '7', creado = Date.now()): Omit<Pendiente, 'estado' | 'intentos'> => ({
    id,
    usuario,
    nombre: 'OV-01',
    creado,
    datos: {
      id,
      objeto_id: 'o1',
      canal: 'QR',
      firma: 'f',
      timestamp: new Date(creado).toISOString(),
      gps: { lat: -3.2581, lng: -79.9554 },
      formulario: { estado: 'SECA', huevos: 0 },
      capturada_offline: true,
    },
    foto: { bytes: new Uint8Array([0xff, 0xd8, 0xff]).buffer, tipo: 'image/jpeg' },
  });

  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    enviar = vi.fn(async () => undefined);
    TestBed.configureTestingModule({ providers: [{ provide: ApiInspecciones, useValue: { enviar } }] });
    TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '7'));
    cola = TestBed.inject(ColaInspecciones);
    sincronizador = TestBed.inject(Sincronizador);
    // La sincronización del arranque ocurre aquí, con la cola todavía vacía
    TestBed.tick();
    await sincronizador.enReposo();
  });
  afterEach(() => sincronizador.detener());

  const reporte = (id: string): Omit<Pendiente, 'estado' | 'intentos'> => ({
    id, usuario: '7', nombre: 'Llanta', creado: Date.now(),
    datos: { id, tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 } },
  });

  it('un 429 del gateway (demasiadas peticiones) no es el límite del día', async () => {
    enviar.mockRejectedValue(new HttpErrorResponse({ status: 429, error: { error: 'Demasiadas peticiones; espera un minuto' } }));
    await cola.agregar(reporte('r1'));
    await sincronizador.sincronizar();
    expect(sincronizador.fallo()).toBe('envio');
  });

  describe('tras el límite del día', () => {
    const HORA = 3_600_000;
    const limite = () => error(429, 'Se alcanzó el límite de reportes de hoy');

    beforeEach(async () => {
      enviar.mockRejectedValue(limite());
      await cola.agregar(reporte('r1'));
      await sincronizador.sincronizar();
      enviar.mockClear();
    });
    afterEach(() => vi.restoreAllMocks());

    it('no reintenta solo ni al volver la señal o hacer otro reporte', async () => {
      await sincronizador.sincronizar();
      await cola.agregar(reporte('r2'));
      await sincronizador.sincronizar();
      expect(enviar).not.toHaveBeenCalled();
      expect(sincronizador.fallo()).toBe('limite');
    });

    it('espera una hora, no segundos', async () => {
      const reloj = vi.spyOn(globalThis, 'setTimeout');
      await sincronizador.sincronizar();
      const esperas = reloj.mock.calls.map((c) => c[1] ?? 0).filter((ms) => ms > 1000);
      expect(esperas).toHaveLength(1);
      expect(esperas[0]).toBeGreaterThan(HORA - 60_000);
    });

    it('pasada la hora lo vuelve a intentar', async () => {
      const ahora = Date.now();
      vi.spyOn(Date, 'now').mockReturnValue(ahora + HORA + 1000);
      enviar.mockResolvedValue(undefined);
      await sincronizador.sincronizar();
      expect(enviar).toHaveBeenCalledTimes(1);
      expect(await cola.buscar('r1')).toBeUndefined();
    });

    it('«Sincronizar ahora» sí lo intenta', async () => {
      await sincronizador.sincronizar({ forzar: true });
      expect(enviar).toHaveBeenCalledTimes(1);
    });

    it('las inspecciones siguen saliendo', async () => {
      enviar.mockResolvedValue(undefined);
      await cola.agregar(nueva('i1'));
      await sincronizador.sincronizar();
      expect(enviar.mock.calls.map(([p]) => p.id)).toEqual(['i1']);
    });
  });

  it('de un reporte enviado no queda nada en el teléfono', async () => {
    enviar.mockResolvedValue(undefined);
    await cola.agregar(reporte('r1'));
    await sincronizador.sincronizar();
    expect(await cola.listar()).toEqual([]);
    expect(await cola.enviadas('7')).toEqual([]);
  });

  it('un reporte que no es imagen (415) queda rechazado', async () => {
    enviar.mockRejectedValue(error(415));
    await cola.agregar(reporte('r1'));
    await sincronizador.sincronizar();
    expect((await cola.buscar('r1'))?.estado).toBe('rechazada');
  });

  it('con el límite del día (429) el reporte espera y se dice por qué', async () => {
    enviar.mockRejectedValue(error(429, 'Se alcanzó el límite de reportes de hoy'));
    await cola.agregar(reporte('r1'));
    await sincronizador.sincronizar();
    expect((await cola.buscar('r1'))?.estado).toBe('pendiente');
    expect(sincronizador.fallo()).toBe('limite');
  });

  it('corregir un reporte rechazado lo devuelve al borrador con su tipo y su foto', async () => {
    const foto = { bytes: new Uint8Array([1]).buffer, tipo: 'image/jpeg' };
    await cola.agregar({ ...reporte('r1'), fotos: [foto] });
    await sincronizador.corregir('r1');
    expect(await cola.buscar('r1')).toBeUndefined();
    const b = await cola.buscarBorrador('7', 'reporte');
    expect(b?.tipoCriadero).toBe('LLANTA');
    expect(b?.fotos).toHaveLength(1);
  });

  const ids = async () => (await cola.listar()).map((p) => p.id);

  it('sin red queda pendiente con su foto y al volver se envía', async () => {
    await cola.agregar(nueva('a'));
    enviar.mockRejectedValueOnce(error(0));
    await sincronizador.sincronizar();
    expect(await cola.listar()).toMatchObject([{ id: 'a', estado: 'pendiente', intentos: 1 }]);
    expect((await cola.listar())[0].foto?.bytes.byteLength).toBe(3);

    await sincronizador.sincronizar();
    expect(await ids()).toEqual([]);
    expect(enviar).toHaveBeenCalledTimes(2);
  });

  it('con el envío automático apagado solo envía si se pide a mano', async () => {
    await TestBed.inject(Ajustes).poner('envioAutomatico', false);
    await cola.agregar(nueva('a'));
    await sincronizador.sincronizar();
    expect(enviar).not.toHaveBeenCalled();
    expect(await ids()).toEqual(['a']);

    await sincronizador.sincronizar({ forzar: true });
    expect(await ids()).toEqual([]);
    await TestBed.inject(Ajustes).poner('envioAutomatico', true);
  });

  it('deja constancia de lo enviado, solo para quien lo envió', async () => {
    await cola.agregar(nueva('a'));
    await sincronizador.sincronizar();
    expect(await cola.enviadas('7')).toMatchObject([{ id: 'a', nombre: 'OV-01' }]);
    expect(await cola.enviadas('8')).toEqual([]);
  });

  it('corregir una rechazada la devuelve a borrador con sus fotos', async () => {
    await cola.agregar(nueva('mala'));
    enviar.mockRejectedValueOnce(error(422, 'Fuera de la geocerca'));
    await sincronizador.sincronizar();

    await sincronizador.corregir('mala');

    expect(await ids()).toEqual([]);
    expect(await cola.buscarBorrador('7', 'o1')).toMatchObject({ canal: 'QR', firma: 'f', estado: 'SECA', huevos: 0 });
    // La cola de antes guardaba una sola foto en `foto`
    expect((await cola.buscarBorrador('7', 'o1'))!.fotos).toHaveLength(1);
  });

  it('al actualizar la base de la versión 1 la cola se conserva', async () => {
    globalThis.indexedDB = new IDBFactory();
    const vieja = await openDB('vectortrack', 1, { upgrade: (db) => void db.createObjectStore('pendientes', { keyPath: 'id' }) });
    await vieja.put('pendientes', { ...nueva('antigua'), estado: 'pendiente', intentos: 0 });
    vieja.close();

    const actual = new ColaInspecciones();
    expect((await actual.listar()).map((p) => p.id)).toEqual(['antigua']);
    expect(await actual.borradores('7')).toEqual([]);
  });

  it('dos disparos a la vez no envían dos veces', async () => {
    await cola.agregar(nueva('a'));
    await Promise.all([sincronizador.sincronizar(), sincronizador.sincronizar()]);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(await ids()).toEqual([]);
  });

  it('envía en el orden de captura', async () => {
    await cola.agregar(nueva('segunda', '7', 2000));
    await cola.agregar(nueva('primera', '7', 1000));
    await sincronizador.sincronizar();
    expect(enviar.mock.calls.map(([p]) => p.id)).toEqual(['primera', 'segunda']);
  });

  it.each([400, 403, 409, 413, 422])('un %i marca la inspección como rechazada y sigue con la demás', async (codigo) => {
    await cola.agregar(nueva('mala', '7', 1000));
    await cola.agregar(nueva('buena', '7', 2000));
    enviar.mockRejectedValueOnce(error(codigo, 'Fuera de la geocerca'));
    await sincronizador.sincronizar();
    expect(await cola.listar()).toMatchObject([{ id: 'mala', estado: 'rechazada', motivo: 'Fuera de la geocerca' }]);

    await sincronizador.sincronizar(); // las rechazadas no se reenvían solas
    expect(enviar).toHaveBeenCalledTimes(2);

    await sincronizador.reintentar('mala');
    expect(await ids()).toEqual([]);
  });

  it.each([0, 500, 503])('un %i detiene el envío y deja todo pendiente', async (codigo) => {
    await cola.agregar(nueva('a', '7', 1000));
    await cola.agregar(nueva('b', '7', 2000));
    enviar.mockRejectedValue(error(codigo));
    await sincronizador.sincronizar();
    expect(enviar).toHaveBeenCalledTimes(1);
    expect((await cola.listar()).map((p) => p.estado)).toEqual(['pendiente', 'pendiente']);
  });

  it('reintenta solo, esperando cada vez más', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await cola.agregar(nueva('a'));
      enviar.mockRejectedValueOnce(error(503)).mockRejectedValueOnce(error(503));
      await sincronizador.sincronizar();
      await vi.advanceTimersByTimeAsync(4_999);
      expect(enviar).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await vi.waitFor(() => expect(enviar).toHaveBeenCalledTimes(2));
      await sincronizador.enReposo();
      await vi.advanceTimersByTimeAsync(10_000);
      await vi.waitFor(() => expect(enviar).toHaveBeenCalledTimes(3));
      await sincronizador.enReposo();
      expect(await ids()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('con un 401 se pausa sin perder nada', async () => {
    await cola.agregar(nueva('a'));
    enviar.mockRejectedValueOnce(error(401));
    await sincronizador.sincronizar();
    expect(await cola.listar()).toMatchObject([{ id: 'a', estado: 'pendiente' }]);
  });

  it('no envía las capturas de otro usuario', async () => {
    await cola.agregar(nueva('ajena', '99'));
    await sincronizador.sincronizar();
    expect(enviar).not.toHaveBeenCalled();
    expect(await ids()).toEqual(['ajena']);
  });

  it('lleva la cuenta de lo que falta por enviar', async () => {
    await cola.agregar(nueva('a'));
    await cola.agregar(nueva('ajena', '99'));
    await sincronizador.contar();
    expect(sincronizador.pendientes()).toBe(1);
    await sincronizador.sincronizar();
    expect(sincronizador.pendientes()).toBe(0);
  });

  it('expone si el envío fue bien, falló o hubo un rechazo', async () => {
    await cola.agregar(nueva('a'));
    enviar.mockRejectedValueOnce(error(503));
    await sincronizador.sincronizar();
    expect([sincronizador.fallo(), sincronizador.ultimoEnvio(), sincronizador.enviando()]).toEqual(['envio', null, false]);

    await sincronizador.sincronizar();
    expect(sincronizador.fallo()).toBeNull();
    expect(sincronizador.ultimoEnvio()).toBeGreaterThan(0);

    await cola.agregar(nueva('mala'));
    enviar.mockRejectedValueOnce(error(422));
    await sincronizador.sincronizar();
    expect(sincronizador.fallo()).toBe('rechazo');
  });

  it('con «Solo Wi-Fi» y datos móviles espera; a mano envía igual', async () => {
    const red = TestBed.inject(Red);
    const retiene = vi.spyOn(red, 'retieneEnvio').mockResolvedValue(true);
    await cola.agregar(nueva('a'));
    await sincronizador.sincronizar();
    expect(enviar).not.toHaveBeenCalled();
    expect(sincronizador.pendientes()).toBe(1);
    expect(sincronizador.fallo()).toBeNull();

    await sincronizador.sincronizar({ forzar: true });
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(await ids()).toEqual([]);
    retiene.mockRestore();
  });
});
