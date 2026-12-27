import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Nombres } from '../core/nombres';
import { Trampas } from '../core/trampas';
import { ApiHistorial, InspeccionPropia } from './api-historial';
import { HistorialPage } from './historial.page';

const visita = (id: string, fotos: string[] = []): InspeccionPropia => ({
  id, objeto_id: 'obj-1', timestamp: '2026-12-20T15:00:00Z', formulario: { estado: 'CON_AGUA', huevos: 3 }, fotos,
});
const preparar = () => {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
      { provide: Trampas, useValue: { conocidas: async () => [] } },
      { provide: Nombres, useValue: { leer: async () => (nombre: string) => ({ nombre, codigo: '' }) } },
    ],
  });
};

describe('Historial: fotos', () => {
  it('cada visita con foto enseña su miniatura; las demás no piden nada', async () => {
    preparar();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:mini', revokeObjectURL: () => {} }));
    const api = TestBed.inject(ApiHistorial);
    vi.spyOn(api, 'lista').mockResolvedValue([visita('v1', ['f1', 'f2']), visita('v2')]);
    vi.spyOn(api, 'numeros').mockResolvedValue({ hoy: 0, semana: 1, total: 2, positivas: 1, huevos: 3 });
    const foto = vi.spyOn(api, 'foto').mockResolvedValue(new Blob(['x']));
    const f = TestBed.createComponent(HistorialPage);
    f.autoDetectChanges();
    await f.componentInstance.ionViewWillEnter();
    await vi.waitFor(() => expect(f.nativeElement.querySelectorAll('app-fotos img')).toHaveLength(2));
    expect(foto.mock.calls).toEqual([['v1', 'f1', true], ['v1', 'f2', true]]);
    f.destroy();
    vi.unstubAllGlobals();
  });
});

describe('ApiHistorial', () => {
  it('pide las fotos propias de una ovitrampa y cada imagen en pequeño o entera', async () => {
    preparar();
    const http = TestBed.inject(HttpTestingController);
    const api = TestBed.inject(ApiHistorial);
    void api.conFoto('obj-1', 6);
    const p = http.expectOne((r) => r.url.includes('/api/inspecciones?'));
    const params = new URLSearchParams(p.request.urlWithParams.split('?')[1]);
    expect(Object.fromEntries(params)).toEqual({ mias: 'true', con_foto: 'true', objeto_id: 'obj-1', tamano: '6' });
    p.flush([]);
    void api.foto('v1', 'f1', true);
    void api.foto('v1', 'f1');
    const [mini, entera] = http.match((r) => r.url.includes('/v1/fotos/f1'));
    expect(mini.request.urlWithParams).toMatch(/\?mini=true$/);
    expect(entera.request.urlWithParams).toMatch(/\/fotos\/f1$/);
    expect(mini.request.responseType).toBe('blob');
  });
});
