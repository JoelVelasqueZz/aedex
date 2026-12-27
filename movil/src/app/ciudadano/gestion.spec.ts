import 'fake-indexeddb/auto';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { ActionSheetController, AlertController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones, Pendiente } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ApiReportes } from './api-reportes';
import { DetalleReportePage } from './detalle-reporte.page';
import { EditarReportePage } from './editar-reporte.page';
import { MisReportesPage } from './mis-reportes.page';
import { Reporte, TEXTO_ESTADO, pasosDeEstado, sePuedeCambiar } from './reporte';

const base: Reporte = {
  id: 'r1', tipo_criadero: 'TANQUE', ubicacion: { lat: -3.258, lng: -79.955 }, tiene_foto: false, simulado: false,
  creado_en: '2026-12-10T10:00:00Z', estado: 'RECIBIDO', canton: 'Machala', version: 'aaaaaaaaaaaaaaaa',
};
const conflicto = (estado_actual: string) => new HttpErrorResponse({ status: 409, error: { estado_actual } });

const nada = () => 0;
const navegar = vi.fn(async () => true);
const conectado = signal(true);
let rol = 'destructive';
let cola: Pendiente[] = [];
const editar = vi.fn(async () => true);
const api = {
  mios: vi.fn(async (): Promise<Reporte[]> => [base]),
  detalle: vi.fn(async (): Promise<Reporte> => base),
  foto: vi.fn(async () => new Blob(['x'], { type: 'image/jpeg' })),
  anular: vi.fn(async (): Promise<Reporte> => ({ ...base, estado: 'ANULADO' })),
  corregir: vi.fn(async (): Promise<Reporte> => base),
  quitarFoto: vi.fn(async (): Promise<Reporte> => base),
  borrarTodos: vi.fn(async () => undefined),
};

function preparar(datos: { id?: string; enCola?: boolean } = {}) {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Router, useValue: { navigateByUrl: navegar } },
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: datos.id ?? 'r1' }), data: { enCola: !!datos.enCola } } } },
      { provide: Red, useValue: { conectado, enEsperaDeWifi: () => false } },
      { provide: ApiReportes, useValue: api },
      { provide: AlertController, useValue: { create: async () => ({ present: async () => undefined, onDidDismiss: async () => ({ role: rol }) }) } },
      { provide: ActionSheetController, useValue: { create: async () => ({ present: async () => undefined, onDidDismiss: async () => ({ data: 'Pasaje', role: 'selected' }) }) } },
      { provide: Sincronizador, useValue: { pendientes: nada, rechazadas: nada, ultimoEnvio: nada, enviando: nada, fallo: nada, propias: async () => cola, sincronizar: async () => undefined, editar } },
    ],
  });
  TestBed.inject(Sesion).usar(tokenDePrueba('CIUDADANO', '9'));
}

beforeEach(() => {
  vi.clearAllMocks();
  api.mios.mockImplementation(async () => [base]);
  conectado.set(true);
  rol = 'destructive';
  cola = [];
  URL.createObjectURL = vi.fn(() => 'blob:prueba');
  URL.revokeObjectURL = vi.fn();
});

const botones = (raiz: HTMLElement) => [...raiz.querySelectorAll<HTMLButtonElement>('button')];
const boton = (raiz: HTMLElement, texto: string) => botones(raiz).find((b) => b.textContent!.trim() === texto);
const limpio = (raiz: HTMLElement) => raiz.textContent!.replace(/\s+/g, ' ');

async function abrir<T extends { ionViewWillEnter(): Promise<void> }>(pagina: new () => T) {
  const f = TestBed.createComponent(pagina);
  await f.componentInstance.ionViewWillEnter();
  await f.whenStable();
  return { f, p: f.componentInstance, raiz: f.nativeElement as HTMLElement };
}

describe('estado anulado', () => {
  it('tiene texto, su línea de pasos y ya no se puede cambiar', () => {
    expect(TEXTO_ESTADO.ANULADO).toBe('Anulado');
    expect(pasosDeEstado('ANULADO').map((p) => [p.texto, p.hecho, p.actual])).toEqual([['Recibido', true, false], ['Anulado', true, true]]);
    expect((['RECIBIDO', 'EN_REVISION', 'POR_CORREGIR', undefined] as const).every((estado) => sePuedeCambiar({ estado }))).toBe(true);
    expect((['ATENDIDO', 'DESCARTADO', 'ANULADO'] as const).some((estado) => sePuedeCambiar({ estado }))).toBe(false);
  });
});

describe('«Mis reportes»: lista', () => {
  const enCola = (extra: Partial<Pendiente> = {}): Pendiente => ({
    id: 'p1', usuario: '9', nombre: 'Llanta', creado: 1, estado: 'pendiente', intentos: 0,
    datos: { id: 'p1', tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 } }, ...extra,
  });

  beforeEach(() => preparar());

  it('cada enviado abre su detalle y no se borra de uno en uno', async () => {
    const { raiz } = await abrir(MisReportesPage);
    expect(boton(raiz, 'Borrar')).toBeUndefined();
    boton(raiz, 'Ver detalle')!.click();
    expect(navegar).toHaveBeenCalledWith('/ciudadano/mis-reportes/r1');
    // Borrar de verdad queda para todos a la vez, también con un solo reporte
    expect(boton(raiz, 'Borrar todos mis reportes enviados')).toBeTruthy();
  });

  it('un anulado se ve marcado como tal', async () => {
    // La lista carga al crearse y al entrar: vale para las dos
    api.mios.mockImplementation(async () => [{ ...base, estado: 'ANULADO' }]);
    const { raiz } = await abrir(MisReportesPage);
    expect(limpio(raiz)).toContain('Anulado');
    expect(boton(raiz, 'Ver detalle')).toBeTruthy();
  });

  it('la línea de estados de un anulado va marcada para pintarse en gris', async () => {
    api.mios.mockImplementation(async () => [{ ...base, estado: 'ANULADO' }, { ...base, id: 'r2' }]);
    const { raiz } = await abrir(MisReportesPage);
    expect([...raiz.querySelectorAll('.ui-pasos')].map((l) => l.classList.contains('anulado'))).toEqual([true, false]);
  });

  it('uno sin enviar se puede editar en la cola', async () => {
    cola = [enCola()];
    const { raiz } = await abrir(MisReportesPage);
    boton(raiz, 'Editar')!.click();
    expect(navegar).toHaveBeenCalledWith('/ciudadano/mis-reportes/pendiente/p1');
  });

  it('si ya había llegado y no se pudo cambiar, solo se descarta: no se ofrece enviarlo otra vez', async () => {
    cola = [enCola({ estado: 'rechazada', motivo: 'Tu reporte ya había llegado.', yaLlego: true })];
    const { raiz } = await abrir(MisReportesPage);
    expect(limpio(raiz)).toContain('Tu reporte ya había llegado.');
    expect(boton(raiz, 'Corregir')).toBeUndefined();
    expect(boton(raiz, 'Reintentar')).toBeUndefined();
    expect(boton(raiz, 'Descartar')).toBeTruthy();
  });
});

describe('detalle de un reporte propio', () => {
  beforeEach(() => preparar());

  it('muestra estado, cantón y foto, y ofrece editar y anular', async () => {
    api.detalle.mockResolvedValueOnce({ ...base, tiene_foto: true, estado: 'EN_REVISION' });
    const { raiz, f } = await abrir(DetalleReportePage);
    await vi.waitFor(() => expect(api.foto).toHaveBeenCalledWith('r1'));
    await f.whenStable();
    expect(limpio(raiz)).toContain('Tanque');
    expect(limpio(raiz)).toContain('En revisión');
    expect(limpio(raiz)).toContain('Machala');
    expect(raiz.querySelector('img')!.getAttribute('src')).toBe('blob:prueba');
    boton(raiz, 'Editar')!.click();
    expect(navegar).toHaveBeenCalledWith('/ciudadano/mis-reportes/r1/editar');
    expect(boton(raiz, 'Anular reporte')).toBeTruthy();
  });

  it('la foto se amplía al tocarla y, si no llega, lo dice y se reintenta', async () => {
    api.foto.mockClear();
    api.foto.mockRejectedValueOnce(new Error('sin red'));
    api.detalle.mockResolvedValueOnce({ ...base, tiene_foto: true, estado: 'EN_REVISION' });
    const { raiz: el } = await abrir(DetalleReportePage);
    const boton = (texto: string) => [...el.querySelectorAll<HTMLButtonElement>('app-fotos button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent!).includes(texto));
    await vi.waitFor(() => expect(boton('Reintentar')).toBeTruthy());
    boton('Reintentar')!.click();
    await vi.waitFor(() => expect(boton('Ampliar')).toBeTruthy());
    boton('Ampliar')!.click();
    await vi.waitFor(() => expect(el.querySelector('dialog img')).toBeTruthy());
    // Ampliarla no la vuelve a pedir
    expect(api.foto).toHaveBeenCalledTimes(2);
  });

  it('dice que la ubicación es aproximada, sin coordenadas y sin fila de foto', async () => {
    const { raiz } = await abrir(DetalleReportePage);
    const filas = [...raiz.querySelectorAll('dl > div')].map((d) => [d.querySelector('dt')!.textContent, d.querySelector('dd')!.textContent]);
    expect(filas).toContainEqual(['Ubicación', 'Aproximada (unos 100 m)']);
    expect(filas.map(([nombre]) => nombre)).not.toContain('Foto');
    expect(limpio(raiz)).not.toMatch(/-3\.258|-79\.955/);
  });

  it('sin GPS no promete los 100 m', async () => {
    api.detalle.mockResolvedValueOnce({ ...base, ubicacion_aproximada: true });
    const { raiz } = await abrir(DetalleReportePage);
    const fila = [...raiz.querySelectorAll('dl > div')].find((d) => d.querySelector('dt')!.textContent === 'Ubicación')!;
    expect(fila.querySelector('dd')!.textContent).toBe('Aproximada, sin GPS');
  });

  it.each([['ANULADO', true], ['RECIBIDO', false]] as const)('%s: línea de estados en gris: %s', async (estado, gris) => {
    api.detalle.mockResolvedValueOnce({ ...base, estado });
    const { raiz } = await abrir(DetalleReportePage);
    expect(raiz.querySelector('.ui-pasos')!.classList.contains('anulado')).toBe(gris);
  });

  it.each(['ATENDIDO', 'DESCARTADO', 'ANULADO'] as const)('%s: ni editar ni anular', async (estado) => {
    api.detalle.mockResolvedValueOnce({ ...base, estado });
    const { raiz } = await abrir(DetalleReportePage);
    expect(limpio(raiz)).toContain(TEXTO_ESTADO[estado]);
    expect(boton(raiz, 'Editar')).toBeUndefined();
    expect(boton(raiz, 'Anular reporte')).toBeUndefined();
  });

  it('anular pide confirmación y deja el reporte como anulado', async () => {
    const { p, raiz, f } = await abrir(DetalleReportePage);
    await p.anular();
    await f.whenStable();
    expect(api.anular).toHaveBeenCalledWith('r1');
    expect(limpio(raiz)).toContain('Anulado');
    expect(boton(raiz, 'Anular reporte')).toBeUndefined();
  });

  it('si no se confirma, no cambia nada', async () => {
    rol = 'cancel';
    const { p } = await abrir(DetalleReportePage);
    await p.anular();
    expect(api.anular).not.toHaveBeenCalled();
  });

  it('si lo atendieron antes (409) lo dice y muestra cómo quedó', async () => {
    api.anular.mockRejectedValueOnce(conflicto('ATENDIDO'));
    const { p, raiz, f } = await abrir(DetalleReportePage);
    api.detalle.mockResolvedValueOnce({ ...base, estado: 'ATENDIDO' });
    await p.anular();
    await f.whenStable();
    expect(limpio(raiz)).toContain('Ya fue atendido; tu reporte no se anuló.');
    expect(boton(raiz, 'Anular reporte')).toBeUndefined();
  });

  it('sin conexión los botones se apagan y dicen por qué', async () => {
    const { raiz, f } = await abrir(DetalleReportePage);
    conectado.set(false);
    await f.whenStable();
    expect(boton(raiz, 'Editar')!.disabled).toBe(true);
    expect(boton(raiz, 'Anular reporte')!.disabled).toBe(true);
    expect(limpio(raiz)).toContain('Para editar o anular necesitas conexión.');
  });
});

describe('editar un reporte enviado', () => {
  beforeEach(() => preparar());

  it('manda lo cambiado con la versión que se estaba viendo y conserva la ubicación', async () => {
    const { p } = await abrir(EditarReportePage);
    p.tipo.set('LLANTA');
    await p.guardar();
    expect(api.corregir).toHaveBeenCalledWith('r1', {
      tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 }, canton: 'Machala', version: 'aaaaaaaaaaaaaaaa',
    });
    expect(api.quitarFoto).not.toHaveBeenCalled();
    expect(navegar).toHaveBeenCalledWith('/ciudadano/mis-reportes/r1');
  });

  it('sin cambios no escribe nada', async () => {
    const { p } = await abrir(EditarReportePage);
    await p.guardar();
    expect(api.corregir).not.toHaveBeenCalled();
    expect(api.quitarFoto).not.toHaveBeenCalled();
    expect(navegar).toHaveBeenCalledWith('/ciudadano/mis-reportes/r1');
  });

  it('quitar solo la foto no reenvía el resto', async () => {
    api.detalle.mockResolvedValueOnce({ ...base, tiene_foto: true });
    const { p } = await abrir(EditarReportePage);
    p.quitarFoto();
    await p.guardar();
    expect(api.quitarFoto).toHaveBeenCalledWith('r1');
    expect(api.corregir).not.toHaveBeenCalled();
  });

  it('volver a medir cambia la zona y quita la marca de aproximada', async () => {
    api.detalle.mockResolvedValueOnce({ ...base, ubicacion_aproximada: true });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (bien: PositionCallback) => bien({ coords: { latitude: -3.301456, longitude: -79.902123, accuracy: 8 }, timestamp: 0 } as GeolocationPosition) },
    });
    const { p } = await abrir(EditarReportePage);
    await p.medir();
    await p.guardar();
    expect(api.corregir).toHaveBeenCalledWith('r1', {
      tipo_criadero: 'TANQUE', ubicacion: { lat: -3.301, lng: -79.902 }, canton: 'Machala', version: 'aaaaaaaaaaaaaaaa',
    });
  });

  it('si lo atendieron mientras se editaba, lo dice y no se guarda', async () => {
    api.corregir.mockRejectedValueOnce(conflicto('ATENDIDO'));
    const { p, raiz, f } = await abrir(EditarReportePage);
    p.tipo.set('LLANTA');
    api.detalle.mockResolvedValueOnce({ ...base, estado: 'ATENDIDO' });
    await p.guardar();
    await f.whenStable();
    expect(limpio(raiz)).toContain('Ya fue atendido; tu cambio no se guardó.');
    expect(boton(raiz, 'Guardar cambios')).toBeUndefined();
    expect(navegar).not.toHaveBeenCalled();
  });

  it('si cambió desde otro lado, vuelve a cargarlo para revisarlo', async () => {
    api.corregir.mockRejectedValueOnce(conflicto('RECIBIDO'));
    const { p, raiz, f } = await abrir(EditarReportePage);
    p.tipo.set('LLANTA');
    api.detalle.mockResolvedValueOnce({ ...base, tipo_criadero: 'CANALETA', version: 'bbbbbbbbbbbbbbbb' });
    await p.guardar();
    await f.whenStable();
    expect(limpio(raiz)).toContain('Este reporte cambió desde que lo abriste.');
    expect(p.tipo()).toBe('CANALETA');
  });

  it('sin conexión no se puede guardar', async () => {
    const { p, raiz, f } = await abrir(EditarReportePage);
    conectado.set(false);
    await f.whenStable();
    expect(boton(raiz, 'Guardar cambios')!.disabled).toBe(true);
    expect(limpio(raiz)).toContain('Para guardar los cambios necesitas conexión.');
    p.tipo.set('LLANTA');
    await p.guardar();
    expect(api.corregir).not.toHaveBeenCalled();
  });
});

describe('editar un reporte sin enviar', () => {
  const pendiente: Pendiente = {
    id: 'p1', usuario: '9', nombre: 'Llanta', creado: 1, estado: 'pendiente', intentos: 0, ubicacionAproximada: 'CANTON',
    datos: { id: 'p1', tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 }, ubicacion_aproximada: true },
    fotos: [{ bytes: new Uint8Array([0xff, 0xd8, 0xff]).buffer, tipo: 'image/jpeg' }],
  };

  beforeEach(async () => {
    preparar({ id: 'p1', enCola: true });
    await TestBed.inject(ColaInspecciones).guardar(pendiente);
  });

  it('cambia la copia del teléfono con el mismo id, también sin conexión', async () => {
    conectado.set(false);
    const { p, raiz } = await abrir(EditarReportePage);
    expect(boton(raiz, 'Guardar cambios')!.disabled).toBe(false);
    p.tipo.set('TANQUE');
    p.quitarFoto();
    await p.guardar();
    expect(editar).toHaveBeenCalledWith('p1', {
      nombre: 'Tanque', ubicacionAproximada: 'CANTON', fotos: [],
      datos: { id: 'p1', tipo_criadero: 'TANQUE', ubicacion: { lat: -3.258, lng: -79.955 }, ubicacion_aproximada: true },
    });
    expect(api.corregir).not.toHaveBeenCalled();
    expect(navegar).toHaveBeenCalledWith('/ciudadano/mis-reportes');
  });

  it('si justo había salido, el cambio va al servidor', async () => {
    editar.mockResolvedValueOnce(false);
    api.detalle.mockResolvedValueOnce({ ...base, id: 'p1', tipo_criadero: 'LLANTA', version: 'cccccccccccccccc' });
    const { p } = await abrir(EditarReportePage);
    p.tipo.set('TANQUE');
    await p.guardar();
    expect(api.corregir).toHaveBeenCalledWith('p1', expect.objectContaining({ tipo_criadero: 'TANQUE', version: 'cccccccccccccccc' }));
  });
});
