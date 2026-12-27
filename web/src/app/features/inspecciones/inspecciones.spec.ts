import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import * as csv from '../../core/csv';
import { Inspeccion } from '../../core/inspecciones-api';
import { Inspecciones } from './inspecciones';

const API = 'http://127.0.0.1:8080/api';
const inspeccion = (id: string, cambio: Partial<Inspeccion> = {}): Inspeccion => ({
  id, objeto_id: 'obj-1', tipo: 'OVITRAMPA', zona_id: 'z-demo', tecnico_id: 7, canal: 'QR', timestamp: '2026-12-13T15:00:00Z',
  gps: { type: 'Point', coordinates: [-79.9554, -3.2581] },
  validacion: { firma_ok: true, manual: false, en_geocerca: true, distancia_m: 4.2, precision_gps_m: 8 },
  formulario: { estado: 'CON_AGUA', huevos: 27 }, fotos: [], capturada_offline: false, recibido_en: '2026-12-13T15:00:05Z', ...cambio,
});

describe('Inspecciones', () => {
  let vista: ComponentFixture<Inspecciones>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = () => el().textContent!.replace(/\s+/g, ' ');
  const todos = <T extends Element = HTMLElement>(s: string) => [...el().querySelectorAll<T>(s)];
  const boton = (nombre: string) => todos<HTMLButtonElement>('button').find((b) => b.textContent!.trim() === nombre)!;
  const panel = () => el().querySelector<HTMLElement>('[role=dialog]')!;
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  const listados = () => api.match((r) => r.url === `${API}/inspecciones`);
  const contestar = (p: TestRequest, items: Inspeccion[], total = items.length) => p.flush(items, { headers: { 'X-Total-Count': String(total) } });
  const responder = async (items: Inspeccion[], total = items.length) => {
    const [p] = listados();
    contestar(p, items, total);
    await asentar();
    return p.request.params.toString();
  };
  const crear = async (zona = 'Zona demo') => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Inspecciones);
    vista.autoDetectChanges();
    await asentar();
    api.expectOne(`${API}/zonas`).flush([{ id: 'z-demo', nombre: zona }]);
    api.expectOne(`${API}/trampas`).flush([{ objeto_id: 'obj-1', nombre: 'OV-DEMO', tipo: 'OVITRAMPA', zona_id: 'z-demo', ubicacion: { coordinates: [-79.9554, -3.2581] } }]);
  };
  const cargar = async (items = [inspeccion('a')], total = items.length) => {
    await crear();
    return responder(items, total);
  };
  const cambiar = async (selector: string, valor: string) => {
    const campo = el().querySelector<HTMLInputElement>(selector)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('change'));
    await asentar();
  };
  const pulsar = async (b: HTMLElement) => {
    b.click();
    await asentar();
  };

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('muestra esqueleto y luego la tabla, con las más recientes primero y SIMULADO una vez', async () => {
    await crear();
    expect(el().querySelector('app-esqueleto')).toBeTruthy();
    expect(await responder([inspeccion('a')])).toBe('tamano=20');
    const fila = el().querySelector('tbody tr')!.textContent!.replace(/\s+/g, ' ');
    for (const dato of ['13/12/2026', 'Ovitrampa', 'Zona demo', 'QR', 'Con agua', '27', 'Firma válida']) expect(fila).toContain(dato);
    expect(texto()).toContain('Más recientes primero');
    expect(el().querySelectorAll('th button')).toHaveLength(0);
    expect(el().querySelectorAll('app-etiqueta-simulado')).toHaveLength(1);
  });

  it('filtra por tipo y fechas en el servidor y pagina con X-Total-Count', async () => {
    await cargar([inspeccion('a')], 45);
    expect(texto()).toContain('1–20 de 45');
    await pulsar(boton('Siguiente'));
    expect(await responder([inspeccion('b')], 45)).toBe('pagina=2&tamano=20');
    await cambiar('#tipo', 'VIVIENDA');
    expect(await responder([])).toBe('tipo=VIVIENDA&tamano=20');
    expect(texto()).toContain('Sin inspecciones con estos filtros');
    await cambiar('#desde', '2026-12-01');
    await responder([]);
    await cambiar('#hasta', '2026-12-13');
    const params = new URLSearchParams(await responder([]));
    expect(params.get('desde')).toBe('2026-12-01T05:00:00.000Z');
    expect(params.get('hasta')).toBe('2026-12-14T05:00:00.000Z');
  });

  it('un rango al revés se explica y no se pide', async () => {
    await cargar();
    await cambiar('#desde', '2026-12-10');
    await responder([]);
    await cambiar('#hasta', '2026-12-01');
    expect(listados()).toHaveLength(0);
    expect(texto()).toContain('«Desde» no puede ser posterior a «Hasta»');
  });

  it('error con reintento', async () => {
    await crear();
    listados()[0].flush({}, { status: 503, statusText: 'x' });
    await asentar();
    expect(el().querySelector('[role=alert]')).toBeTruthy();
    await pulsar(boton('Reintentar'));
    await responder([inspeccion('a')]);
    expect(el().querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('el detalle muestra campos, sin datos del técnico, y lleva al mapa', async () => {
    await cargar();
    await pulsar(el().querySelector<HTMLElement>('tbody button')!);
    const t = panel().textContent!.replace(/\s+/g, ' ');
    for (const dato of ['OV-DEMO', '-3.25810, -79.95540', '8 m', '4,2 m', '27']) expect(t).toContain(dato);
    expect(t).not.toContain('Técnico');
    // Sin rótulos repetidos: canal y validación no dicen «Manual» dos veces
    expect(t).not.toMatch(/Manual\. Manual/);
    expect(t).toContain('Sin fotos');
    api.expectNone((r) => r.url.includes('/fotos/'));
    const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    boton('Ver en el mapa').click();
    expect(ir).toHaveBeenCalledWith(['/mapa'], { queryParams: { lat: -3.2581, lng: -79.9554, etiqueta: 'OV-DEMO' } });
  });

  it('el nombre legible va primero y el código debajo; un código OV se queda igual', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Inspecciones);
    vista.autoDetectChanges();
    await asentar();
    api.expectOne(`${API}/trampas`).flush([{ objeto_id: 'obj-1', nombre: 'SIM-MARCABELI-CENTRO-01' }, { objeto_id: 'obj-2', nombre: 'OV-0028' }]);
    await responder([inspeccion('a'), inspeccion('b', { objeto_id: 'obj-2' })]);
    const punto = (n: number) => todos('.punto')[n];
    // Sin la zona todavía no se inventa un lugar
    expect(punto(0).firstChild!.textContent).toBe('SIM-MARCABELI-CENTRO-01');
    api.expectOne(`${API}/zonas`).flush([{ id: 'z-demo', nombre: 'Marcabelí Centro (simulado)' }]);
    await asentar();
    expect(punto(0).firstChild!.textContent).toBe('Marcabelí Centro, ovitrampa 1');
    expect(punto(0).querySelector('.menor')!.textContent).toBe('SIM-MARCABELI-CENTRO-01');
    expect(punto(1).firstChild!.textContent).toBe('OV-0028');
    await pulsar(todos<HTMLElement>('tbody button')[0]);
    expect(panel().querySelector('dd')!.textContent).toBe('Marcabelí Centro, ovitrampa 1SIM-MARCABELI-CENTRO-01');
  });

  it('pide las fotos con la sesión, las muestra y libera la memoria al cerrar', async () => {
    const crearUrl = vi.fn(() => 'blob:foto-1');
    const liberar = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: crearUrl, revokeObjectURL: liberar }));
    await cargar([inspeccion('a', { fotos: ['f1'] })]);
    await pulsar(el().querySelector<HTMLElement>('tbody button')!);
    const p = api.expectOne(`${API}/inspecciones/a/fotos/f1`);
    expect(p.request.responseType).toBe('blob');
    p.flush(new Blob(['x'], { type: 'image/png' }));
    await asentar();
    expect(panel().querySelector('img')!.getAttribute('src')).toBe('blob:foto-1');
    expect(panel().querySelector('img')!.getAttribute('alt')).toContain('Foto 1');
    await pulsar(panel().querySelector<HTMLElement>('.cerrar')!);
    expect(liberar).toHaveBeenCalledWith('blob:foto-1');
  });

  it('la foto se amplía al tocarla sin pedirla otra vez, y Escape no cierra el detalle', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:foto-1', revokeObjectURL: () => {} }));
    await cargar([inspeccion('a', { fotos: ['f1'] })]);
    await pulsar(el().querySelector<HTMLElement>('tbody button')!);
    api.expectOne(`${API}/inspecciones/a/fotos/f1`).flush(new Blob(['x']));
    await asentar();
    await pulsar(panel().querySelector<HTMLElement>('app-fotos button')!);
    const grande = panel().querySelector('dialog')!;
    expect(grande.querySelector('img')!.getAttribute('src')).toBe('blob:foto-1');
    api.expectNone((r) => r.url.includes('/fotos/'));
    grande.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await asentar();
    expect(panel().querySelector('dialog')).toBeNull();
    expect(panel()).toBeTruthy();
  });

  it('la tabla dice cuáles tienen foto y se pueden ver solo esas', async () => {
    await cargar([inspeccion('a', { fotos: ['f1'] }), inspeccion('b')]);
    expect(todos('tbody tr').map((f) => f.textContent!.includes('Con foto'))).toEqual([true, false]);
    const casilla = el().querySelector<HTMLInputElement>('#con-foto')!;
    casilla.checked = true;
    casilla.dispatchEvent(new Event('change'));
    await asentar();
    expect(await responder([inspeccion('a', { fotos: ['f1'] })])).toBe('con_foto=true&tamano=20');
    await pulsar(boton('Limpiar filtros'));
    expect(await responder([])).toBe('tamano=20');
    expect(casilla.checked).toBe(false);
  });

  it('exporta todas las páginas de lo filtrado, con la leyenda de simulados y sin fórmulas', async () => {
    const descargar = vi.spyOn(csv.descargas, 'guardar').mockImplementation(() => {});
    await cargar([inspeccion('a')], 150);
    await pulsar(boton('Exportar CSV'));
    const primera = listados()[0];
    expect(primera.request.params.toString()).toBe('tamano=100');
    contestar(primera, [inspeccion('a', { formulario: { estado: 'SECA', huevos: 0, observaciones: '=1+1' } })], 150);
    await asentar();
    const segunda = listados()[0];
    expect(segunda.request.params.toString()).toBe('pagina=2&tamano=100');
    contestar(segunda, [inspeccion('b')], 150);
    await asentar();
    const [nombre, contenido] = descargar.mock.calls[0];
    expect(nombre).toContain('SIMULADO');
    const lineas = contenido.replace(/^﻿/, '').split('\r\n');
    expect(lineas[0]).toBe('DATOS SIMULADOS');
    expect(lineas).toHaveLength(5);
    expect(lineas[2]).toContain(`'=1+1`);
    expect(contenido).not.toContain('tecnico');
  });

  it('«(simulado)» no sale en la tabla, el filtro ni el detalle, pero el CSV lo conserva', async () => {
    const guardar = vi.spyOn(csv.descargas, 'guardar').mockImplementation(() => {});
    await crear('Centro (simulado)');
    await responder([inspeccion('a')]);
    await pulsar(todos('tbody tr button, tbody tr')[0]);
    expect(texto()).toContain('Centro');
    expect(texto()).not.toContain('(simulado)');
    await pulsar(boton('Exportar CSV'));
    contestar(listados()[0], [inspeccion('a')]);
    await asentar();
    expect(guardar.mock.calls[0][1]).toContain('Centro (simulado)');
  });

  it('en una inspección manual, el canal no se repite en la lectura ni en la tabla', async () => {
    await cargar([inspeccion('m', { canal: 'MANUAL', validacion: { firma_ok: false, manual: true, en_geocerca: true, distancia_m: 3 } })]);
    const celdas = [...el().querySelectorAll('tbody td')].map((c) => c.textContent!.trim());
    expect(celdas).toContain('Sin firma');
    expect(celdas).not.toContain('Manual, sin firma');
    await pulsar(el().querySelector<HTMLElement>('tbody button')!);
    const lectura = [...panel().querySelectorAll('dt')].find((d) => d.textContent === 'Lectura')!.nextElementSibling!;
    expect(lectura.textContent!.trim()).toBe('Manual, sin firma');
  });
});
