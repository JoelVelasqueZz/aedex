import 'fake-indexeddb/auto';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ApiInspecciones, CambioNoGuardado } from './api-inspecciones';
import { ColaInspecciones, Pendiente } from './cola';
import { Sincronizador } from './sincronizador';

const LUGAR = { lat: -3.258, lng: -79.955 };
const nuevo = (id: string, usuario = '9'): Omit<Pendiente, 'estado' | 'intentos'> => ({
  id, usuario, nombre: 'Llanta', creado: 1, datos: { id, tipo_criadero: 'LLANTA', ubicacion: LUGAR },
});
const cambios = (id: string): Pick<Pendiente, 'datos' | 'nombre' | 'ubicacionAproximada' | 'fotos'> => ({
  nombre: 'Tanque', ubicacionAproximada: undefined, fotos: [], datos: { id, tipo_criadero: 'TANQUE', ubicacion: LUGAR },
});

describe('cambiar un reporte que aún no sale', () => {
  let cola: ColaInspecciones;
  let sincronizador: Sincronizador;
  let enviar: ReturnType<typeof vi.fn<(p: Pendiente) => Promise<void>>>;
  const sinRed = () => Promise.reject(new HttpErrorResponse({ status: 0 }));

  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    enviar = vi.fn(async () => undefined);
    TestBed.configureTestingModule({ providers: [{ provide: ApiInspecciones, useValue: { enviar } }] });
    TestBed.inject(Sesion).usar(tokenDePrueba('CIUDADANO', '9'));
    cola = TestBed.inject(ColaInspecciones);
    sincronizador = TestBed.inject(Sincronizador);
    TestBed.tick();
    await sincronizador.enReposo();
  });
  afterEach(() => sincronizador.detener());

  it('cambia la copia del teléfono con el mismo id, la marca como editada y vuelve a intentar', async () => {
    enviar.mockImplementation(sinRed);
    await cola.agregar(nuevo('p1'));
    await cola.guardar({ ...(await cola.buscar('p1'))!, estado: 'rechazada', motivo: 'algo' });

    expect(await sincronizador.editar('p1', cambios('p1'))).toBe(true);
    await sincronizador.enReposo();

    const [p] = await cola.listar();
    expect(p).toMatchObject({ id: 'p1', nombre: 'Tanque', editado: true, estado: 'pendiente', datos: { tipo_criadero: 'TANQUE' } });
    expect(p.motivo).toBeUndefined();
    expect(enviar).toHaveBeenCalledWith(expect.objectContaining({ datos: expect.objectContaining({ tipo_criadero: 'TANQUE' }) }));
  });

  it('el de otra persona, o uno que ya salió, no se toca', async () => {
    await cola.agregar(nuevo('ajeno', '7'));
    expect(await sincronizador.editar('ajeno', cambios('ajeno'))).toBe(false);
    expect(await sincronizador.editar('no-esta', cambios('no-esta'))).toBe(false);
    expect((await cola.buscar('ajeno'))!.datos).toMatchObject({ tipo_criadero: 'LLANTA' });
    expect(await cola.buscar('no-esta')).toBeUndefined();
  });

  it('si se está enviando, espera: no pisa el envío ni deja una copia suelta', async () => {
    let soltar!: () => void;
    enviar.mockImplementation(() => new Promise<void>((listo) => (soltar = listo)));
    await cola.agregar(nuevo('p1'));
    const envio = sincronizador.sincronizar({ forzar: true });
    await vi.waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));

    const edicion = sincronizador.editar('p1', cambios('p1'));
    soltar();
    await envio;

    expect(await edicion).toBe(false);
    expect(await cola.listar()).toEqual([]);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it('si ya había llegado y no se deja cambiar, queda en «Necesita tu atención»', async () => {
    enviar.mockRejectedValue(new CambioNoGuardado(new HttpErrorResponse({ status: 409, error: { message: 'Este reporte ya fue revisado' } })));
    await cola.agregar(nuevo('p1'));
    await sincronizador.sincronizar({ forzar: true });
    expect(await cola.buscar('p1')).toMatchObject({
      estado: 'rechazada', yaLlego: true, motivo: 'Tu reporte ya había llegado y el cambio no se guardó: Este reporte ya fue revisado',
    });
  });
});

describe('reenvío de un reporte editado que ya había llegado', () => {
  const viejo = { id: 'r1', tipo_criadero: 'TANQUE', ubicacion: LUGAR, tiene_foto: false, version: 'aaaaaaaaaaaaaaaa' };
  const pendiente = (extra: Partial<Pendiente> = {}): Pendiente => ({
    id: 'r1', usuario: '9', nombre: 'Llanta', creado: 1, estado: 'pendiente', intentos: 1,
    datos: { id: 'r1', tipo_criadero: 'LLANTA', ubicacion: LUGAR }, ...extra,
  });

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }));
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  const pedida = async (metodo: string, url: string): Promise<TestRequest> => {
    let r!: TestRequest;
    await vi.waitFor(() => void (r = TestBed.inject(HttpTestingController).expectOne({ method: metodo, url })));
    return r;
  };
  const RUTA = '/api/inspecciones/reportes';

  it('manda el cambio con la versión que devolvió el servidor', async () => {
    const envio = TestBed.inject(ApiInspecciones).enviar(pendiente({ editado: true }));
    (await pedida('POST', RUTA)).flush(viejo);
    const put = await pedida('PUT', `${RUTA}/r1`);
    expect(put.request.body).toEqual({ tipo_criadero: 'LLANTA', ubicacion: LUGAR, publicar_foto: true, version: 'aaaaaaaaaaaaaaaa' });
    put.flush({});
    await envio;
  });

  it('si la foto se quitó en el teléfono, también la quita del servidor', async () => {
    const envio = TestBed.inject(ApiInspecciones).enviar(pendiente({ editado: true, fotos: [] }));
    (await pedida('POST', RUTA)).flush({ ...viejo, tipo_criadero: 'LLANTA', tiene_foto: true });
    (await pedida('DELETE', `${RUTA}/r1/foto`)).flush({});
    await envio;
  });

  it('si coincide, o si no se editó, no manda nada más', async () => {
    const igual = TestBed.inject(ApiInspecciones).enviar(pendiente({ editado: true }));
    (await pedida('POST', RUTA)).flush({ ...viejo, tipo_criadero: 'LLANTA' });
    await igual;
    // Sin editar en el teléfono, lo del servidor manda: pudo cambiarse desde «Enviados»
    const sinEditar = TestBed.inject(ApiInspecciones).enviar(pendiente());
    (await pedida('POST', RUTA)).flush(viejo);
    await sinEditar;
  });

  it('si ya no se puede cambiar, lo dice aparte de un rechazo del envío', async () => {
    const envio = TestBed.inject(ApiInspecciones).enviar(pendiente({ editado: true }));
    const fallo = expect(envio).rejects.toBeInstanceOf(CambioNoGuardado);
    (await pedida('POST', RUTA)).flush(viejo);
    (await pedida('PUT', `${RUTA}/r1`)).flush({ estado_actual: 'ATENDIDO' }, { status: 409, statusText: 'Conflict' });
    await fallo;
  });
});
