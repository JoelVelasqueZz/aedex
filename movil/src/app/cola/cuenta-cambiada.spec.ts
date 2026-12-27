import 'fake-indexeddb/auto';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { sesionInterceptor } from '../core/interceptor';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ColaInspecciones, Pendiente } from './cola';
import { PendientesPage } from './pendientes.page';
import { Sincronizador } from './sincronizador';

/** Administración desactiva a un técnico o le cambia el rol con registros sin enviar en su teléfono. */
describe('cuenta desactivada o con otro rol', () => {
  let cola: ColaInspecciones;
  let sincronizador: Sincronizador;
  let sesion: Sesion;
  let http: HttpTestingController;
  const INSPECCION = '/api/inspecciones';
  const INSTALACION = '/api/objetos/o9/instalacion';
  const CORTE = { codigo: 'CUENTA_CAMBIADA', error: 'Tu cuenta cambió. Entra de nuevo' };

  const inspeccion = (id: string, creado: number): Omit<Pendiente, 'estado' | 'intentos'> => ({
    id, usuario: '7', nombre: `Inspección ${id}`, creado,
    datos: {
      id, objeto_id: 'o1', canal: 'QR', firma: 'f', timestamp: new Date(creado).toISOString(), gps: { lat: -3.25, lng: -79.95 },
      formulario: { estado: 'SECA', huevos: 0 }, capturada_offline: true,
    },
  });
  const instalacion = (creado: number): Omit<Pendiente, 'estado' | 'intentos'> => ({
    id: 'i9', usuario: '7', nombre: 'Instalación de OV-0009', creado,
    datos: { id: 'i9', objeto_id: 'o9', firma: 'f', gps: { lat: -3.25, lng: -79.95, precision: 9 }, capturado_en: new Date(creado).toISOString(), capturado_offline: true },
  });
  const entrar = (rol = 'TECNICO', segundos = 3600) => {
    sesion.usar(tokenDePrueba(rol, '7', segundos));
    TestBed.tick(); // dispara la sincronización de después del login
  };
  const llega = (url: string): Promise<TestRequest> => vi.waitFor(() => http.expectOne(url));
  const idDe = (p: TestRequest) => JSON.parse((p.request.body as FormData).get('datos') as string).id;
  const estados = async () => (await cola.listar()).map((p) => `${p.id}:${p.estado}`);

  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([sesionInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigateByUrl: vi.fn(async () => true), navigate: vi.fn(async () => true) } },
        { provide: AlertController, useValue: {} },
      ],
    });
    sesion = TestBed.inject(Sesion);
    http = TestBed.inject(HttpTestingController);
    cola = TestBed.inject(ColaInspecciones);
    sincronizador = TestBed.inject(Sincronizador);
    TestBed.tick();
    await sincronizador.enReposo();
  });
  afterEach(() => {
    sincronizador.detener();
    http.verify();
  });

  it('desactivado a mitad de envío: lo que falta queda intacto y al reactivarlo sale una vez y en orden', async () => {
    for (const [i, id] of ['a', 'b', 'c'].entries()) await cola.agregar(inspeccion(id, 1000 + i));
    entrar();
    (await llega(INSPECCION)).flush({}, { status: 201, statusText: 'x' });
    (await llega(INSPECCION)).flush(CORTE, { status: 401, statusText: 'x' });
    await sincronizador.enReposo();
    expect(sesion.usuario()).toBeNull();
    expect(await estados()).toEqual(['b:pendiente', 'c:pendiente']);

    entrar('TECNICO', 3700);
    const salidas: string[] = [];
    for (let i = 0; i < 2; i++) {
      const p = await llega(INSPECCION);
      salidas.push(idDe(p));
      p.flush({}, { status: 201, statusText: 'x' });
    }
    await sincronizador.enReposo();
    expect(salidas).toEqual(['b', 'c']);
    expect(await estados()).toEqual([]);
  });

  it('un 401 tardío del token anterior no cierra la sesión nueva y la cola sale igual', async () => {
    await cola.agregar(inspeccion('a', 1000));
    entrar();
    const tardia = await llega(INSPECCION);
    entrar('TECNICO', 3700);
    const nuevo = sesion.token;
    tardia.flush(CORTE, { status: 401, statusText: 'x' });
    const otra = await llega(INSPECCION);
    expect(sesion.token).toBe(nuevo);
    expect(otra.request.headers.get('Authorization')).toBe(`Bearer ${nuevo}`);
    otra.flush({}, { status: 201, statusText: 'x' });
    await sincronizador.enReposo();
    expect(await estados()).toEqual([]);
  });

  it('si pasa a supervisión, las inspecciones salen y la instalación espera en vez de quedar rechazada', async () => {
    await cola.agregar(instalacion(1000));
    await cola.agregar(inspeccion('a', 2000));
    entrar('SUPERVISOR');
    (await llega(INSPECCION)).flush({}, { status: 201, statusText: 'x' });
    await sincronizador.enReposo();
    http.expectNone(INSTALACION);
    expect(await estados()).toEqual(['i9:pendiente']);
    // Ni pidiéndolo a mano: el servidor no la aceptaría
    await sincronizador.sincronizar({ forzar: true });
    http.expectNone(INSTALACION);
    expect(sincronizador.pendientes()).toBe(1);

    const vista = TestBed.createComponent(PendientesPage);
    await vista.componentInstance.ionViewWillEnter();
    await vista.whenStable();
    expect(vista.nativeElement.textContent).toContain('Solo la envía un técnico');
    expect(vista.nativeElement.textContent).not.toContain('Lista para enviar');
  });

  it('un reporte ciudadano espera si pasa al equipo, y sale si vuelve a ciudadanía', async () => {
    const REPORTE = '/api/inspecciones/reportes';
    await cola.agregar({
      id: 'r1', usuario: '7', nombre: 'Reporte', creado: 1000,
      datos: { id: 'r1', tipo_criadero: 'LLANTA', timestamp: new Date(1000).toISOString(), gps: { lat: -3.25, lng: -79.95 } } as unknown as Pendiente['datos'],
    });
    entrar('TECNICO');
    (await llega(REPORTE)).flush({ error: 'Tu rol no permite esta acción' }, { status: 403, statusText: 'x' });
    await sincronizador.enReposo();
    // Con saberlo una vez basta: no se vuelve a subir, ni pidiéndolo a mano
    await sincronizador.sincronizar({ forzar: true });
    entrar('SUPERVISOR');
    await sincronizador.enReposo();
    http.expectNone(REPORTE);
    expect(await estados()).toEqual(['r1:pendiente']);
    const vista = TestBed.createComponent(PendientesPage);
    await vista.componentInstance.ionViewWillEnter();
    await vista.whenStable();
    expect(vista.nativeElement.textContent).toContain('Es un reporte ciudadano. Se enviará solo si tu cuenta vuelve a ciudadanía.');
    expect(vista.nativeElement.textContent).not.toContain('Solo la envía un técnico');

    entrar('CIUDADANO');
    (await llega(REPORTE)).flush({}, { status: 201, statusText: 'x' });
    await sincronizador.enReposo();
    expect(await estados()).toEqual([]);
  });

  it('si vuelve a ser técnico, la instalación sale sola', async () => {
    await cola.agregar(instalacion(1000));
    entrar('ADMIN');
    await sincronizador.enReposo();
    entrar('TECNICO');
    (await llega(INSTALACION)).flush({ id: 'o9', nombre: 'OV-0009' }, { status: 201, statusText: 'x' });
    await sincronizador.enReposo();
    expect(await estados()).toEqual([]);
  });
});
