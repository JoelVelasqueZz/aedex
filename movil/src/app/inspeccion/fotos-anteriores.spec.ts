import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IDBFactory } from 'fake-indexeddb';
import { Sesion } from '../core/sesion';
import { Trampas } from '../core/trampas';
import { ApiHistorial, InspeccionPropia } from '../historial/api-historial';
import { tokenDePrueba } from '../testing/testing';
import { InspeccionPage } from './inspeccion.page';

const ID = '9f2c7d10-3b6a-4e58-8d21-5a4c1b7e9f03';
const visita = (id: string, fotos: string[]): InspeccionPropia => ({
  id, objeto_id: ID, timestamp: '2026-12-18T15:00:00Z', formulario: { estado: 'SECA', huevos: 0 }, fotos,
});

describe('Inspección: tus fotos anteriores', () => {
  let conFoto: ReturnType<typeof vi.fn>;
  const abrir = async (rol = 'TECNICO', objetoId = ID) => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: Trampas, useValue: { buscar: async () => undefined } },
        { provide: ApiHistorial, useValue: { conFoto, foto: async () => new Blob(['x']) } },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba(rol, '7'));
    const f = TestBed.createComponent(InspeccionPage);
    f.componentRef.setInput('objetoId', objetoId);
    f.autoDetectChanges();
    await f.componentInstance.ionViewWillEnter();
    await new Promise((r) => setTimeout(r));
    await f.whenStable();
    return f.nativeElement as HTMLElement;
  };

  beforeEach(() => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:mini', revokeObjectURL: () => {} }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('muestra las seis últimas con su fecha', async () => {
    conFoto = vi.fn(async () => [visita('v1', ['a', 'b', 'c', 'd']), visita('v2', ['e', 'f', 'g'])]);
    const el = await abrir();
    expect(conFoto).toHaveBeenCalledWith(ID, 6);
    expect(el.textContent).toContain('Tus fotos anteriores');
    expect(el.querySelectorAll('app-fotos img')).toHaveLength(6);
    expect(el.querySelector('app-fotos')!.textContent).toContain('18/12/2026');
  });

  it.each([
    ['sin ninguna', async () => []],
    ['sin señal', async () => Promise.reject(new Error('sin red'))],
  ])('%s no sale nada y el formulario sigue igual', async (_, respuesta) => {
    conFoto = vi.fn(respuesta);
    const el = await abrir();
    expect(el.textContent).not.toContain('Tus fotos anteriores');
    expect(el.textContent).toContain('¿Cómo está la ovitrampa?');
    expect(el.querySelector('app-aviso')).toBeNull();
  });
});
