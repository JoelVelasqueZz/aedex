import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Canton } from '../../core/canton';
import { Reportes } from './reportes';
import { ReporteCiudadano } from './reportes-api';

const API = 'http://127.0.0.1:8080/api/inspecciones/revision';
const reporte = (id: string, cambio: Partial<ReporteCiudadano> = {}): ReporteCiudadano => ({
  id, tipo_criadero: 'TANQUE', canton: 'Machala', estado: 'RECIBIDO', creado_en: '2026-12-13T15:00:00Z', simulado: false,
  // Llegan de la API, pero el panel no los enseña
  ubicacion: { lat: -3.258, lng: -79.955 }, tiene_foto: true, revisor_id: '41', ...cambio,
});
const RESUMEN = { total: 12, anulados: 2, por_canton: { Machala: 7, Pasaje: 5 } };

describe('Reportes ciudadanos', () => {
  let vista: ComponentFixture<Reportes>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = () => el().textContent!.replace(/\s+/g, ' ');
  const filas = () => [...el().querySelectorAll('tbody tr')].map((f) => [...f.querySelectorAll('td')].map((c) => c.textContent!.trim()));
  const boton = (nombre: string) => [...el().querySelectorAll('button')].find((b) => b.textContent!.trim() === nombre);
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  const listados = () => api.match((r) => r.url === API);
  const contestar = async (p: TestRequest, items: ReporteCiudadano[], siguiente: string | null = null) => {
    p.flush({ items, siguiente });
    await asentar();
  };
  const responder = async (items: ReporteCiudadano[], siguiente: string | null = null) => {
    const [p] = listados();
    await contestar(p, items, siguiente);
    return p.request.params.toString();
  };
  const resumir = async () => {
    for (const p of api.match(`${API}/resumen`)) p.flush(RESUMEN);
    await asentar();
  };
  const crear = async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Reportes);
    vista.autoDetectChanges();
    await asentar();
  };

  afterEach(() => localStorage.clear());

  it('lista los reportes con su estado; los anulados se ven como tales y nada identifica a la persona', async () => {
    await crear();
    expect(el().querySelector('app-esqueleto')).toBeTruthy();
    expect(await responder([reporte('a', { estado: 'ANULADO' }), reporte('b', { estado: 'ATENDIDO', motivo: 'VISITADO', tipo_criadero: 'LLANTA' })])).toBe('limite=50');
    await resumir();

    expect(filas().map((f) => f.slice(1))).toEqual([
      ['Tanque', 'Machala', 'Anulado', '—'],
      ['Llanta', 'Machala', 'Atendido', 'Visitado por el equipo'],
    ]);
    expect(texto()).toContain('13/12/2026');
    for (const nada of ['41', '-3.258', '-79.955']) expect(texto()).not.toContain(nada);
    expect(el().querySelector('img')).toBeNull();
  });

  it('dice cuántos cuentan y, aparte, cuántos se anularon', async () => {
    await crear();
    await responder([reporte('a')]);
    await resumir();
    expect(texto()).toContain('En toda la provincia: 12 reportes. Anulados por quien reportó, que no cuentan: 2.');
  });

  it('filtra por estado y por el cantón de la barra', async () => {
    await crear();
    await responder([reporte('a')]);
    await resumir();

    const estado = el().querySelector<HTMLSelectElement>('#estado')!;
    expect([...estado.options].map((o) => o.textContent!.trim())).toEqual([
      'Todos los estados', 'Recibido', 'En revisión', 'Por corregir', 'Atendido', 'Descartado', 'Anulado',
    ]);
    estado.value = 'ANULADO';
    estado.dispatchEvent(new Event('change'));
    await asentar();
    expect(await responder([])).toBe('estado=ANULADO&limite=50');
    expect(texto()).toContain('Sin reportes con estos filtros');

    TestBed.inject(Canton).elegir('machala');
    await asentar();
    expect(await responder([])).toBe('estado=ANULADO&canton=Machala&limite=50');
    await resumir();
    expect(texto()).toContain('En Machala: 7 reportes, sin contar los anulados.');
  });

  it('la fila dice si hay foto; se pide una sola vez al abrir el reporte y se amplía', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:reporte', revokeObjectURL: () => {} }));
    await crear();
    await responder([reporte('a', { estado: 'DESCARTADO', motivo: 'DUPLICADO' }), reporte('b', { tiene_foto: false })]);
    await resumir();
    expect([...el().querySelectorAll('tbody tr')].map((f) => f.textContent!.includes('Con foto'))).toEqual([true, false]);
    // Cada foto que se pide queda registrada como vista: la lista no puede pedir ninguna
    api.expectNone((r) => r.url.endsWith('/foto'));

    el().querySelector<HTMLElement>('tbody .abrir')!.click();
    await asentar();
    api.expectOne(`${API}/a/foto`).flush(new Blob(['x']));
    await asentar();
    const panel = el().querySelector('[role=dialog]')!;
    for (const dato of ['Tanque', 'Machala', 'Descartado', 'Duplicado']) expect(panel.textContent).toContain(dato);
    // Es la única foto del reporte: ocupa el ancho del panel, no el de una miniatura
    expect(panel.querySelector('app-fotos')!.classList).toContain('ancha');
    panel.querySelector<HTMLElement>('app-fotos button')!.click();
    await asentar();
    expect(panel.querySelector('dialog img')!.getAttribute('src')).toBe('blob:reporte');
    api.expectNone((r) => r.url.endsWith('/foto'));
    vi.unstubAllGlobals();
  });

  it('un reporte sin foto lo dice y no pide nada; al cambiar el filtro se cierra', async () => {
    await crear();
    await responder([reporte('b', { tiene_foto: false })]);
    await resumir();
    el().querySelector<HTMLElement>('tbody .abrir')!.click();
    await asentar();
    expect(el().querySelector('[role=dialog]')!.textContent).toContain('Sin foto');
    api.expectNone((r) => r.url.endsWith('/foto'));
    TestBed.inject(Canton).elegir('machala');
    await asentar();
    await responder([]);
    expect(el().querySelector('[role=dialog]')).toBeNull();
  });

  it('«Ver más» añade la página siguiente con su cursor', async () => {
    await crear();
    await responder([reporte('a')], '2026-12-13T15:00:00.000Z');
    boton('Ver más')!.click();
    await asentar();
    expect(await responder([reporte('b', { tipo_criadero: 'OTRO' })])).toContain('antes=2026-12-13T15:00:00.000Z');
    expect(filas().map((f) => f[1])).toEqual(['Tanque', 'Otro']);
    expect(boton('Ver más')).toBeUndefined();
  });

  it('una respuesta atrasada no pisa el filtro nuevo, y el error se puede reintentar', async () => {
    await crear();
    const [atrasada] = listados();
    TestBed.inject(Canton).elegir('pasaje');
    await asentar();
    const [actual] = listados();
    await contestar(actual, [reporte('p', { canton: 'Pasaje' })]);
    await contestar(atrasada, [reporte('m')]);
    expect(filas().map((f) => f[2])).toEqual(['Pasaje']);

    TestBed.inject(Canton).elegir('machala');
    await asentar();
    listados()[0].error(new ProgressEvent('error'));
    await asentar();
    expect(texto()).toContain('No se pudieron cargar los reportes.');
    boton('Reintentar')!.click();
    await asentar();
    await responder([reporte('m')]);
    expect(filas()).toHaveLength(1);
  });
});
