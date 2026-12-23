import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones } from '../cola/cola';
import { Sesion } from '../core/sesion';
import { Trampas } from '../core/trampas';
import { tokenDePrueba } from '../testing/testing';
import { InspeccionPage } from './inspeccion.page';

const ID = '9f2c7d10-3b6a-4e58-8d21-5a4c1b7e9f03';

it('volver justo después de contar no pierde el conteo: queda en el borrador', async () => {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: Trampas, useValue: { buscar: async () => undefined } }],
  });
  TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '7'));
  const f = TestBed.createComponent(InspeccionPage);
  f.componentRef.setInput('objetoId', ID);
  await f.componentInstance.ionViewWillEnter();
  await f.whenStable();
  f.componentInstance.elegirEstado('CON_AGUA');
  f.componentInstance.teclear('7');
  f.componentInstance.ionViewWillLeave();
  await vi.waitFor(async () => expect(await TestBed.inject(ColaInspecciones).buscarBorrador('7', ID)).toMatchObject({ estado: 'CON_AGUA', huevos: 7 }));
});
