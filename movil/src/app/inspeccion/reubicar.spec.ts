import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Sincronizador } from '../cola/sincronizador';
import { Sesion } from '../core/sesion';
import { Trampas } from '../core/trampas';
import { AjustesPage } from '../cuenta/ajustes.page';
import { tokenDePrueba } from '../testing/testing';
import { InspeccionPage } from './inspeccion.page';
import 'fake-indexeddb/auto';

const ID = '9f2c7d10-3b6a-4e58-8d21-5a4c1b7e9f03';
const trampa = { objeto_id: ID, nombre: 'OV-0013', tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z1', ubicacion: { type: 'Point', coordinates: [-79.96, -3.26] } };

const preparar = (rol: string, tipo = 'OVITRAMPA') => {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
      { provide: Trampas, useValue: { buscar: async () => ({ ...trampa, tipo }) } },
      { provide: Sincronizador, useValue: { pendientes: () => 0, rechazadas: () => 0, ultimoEnvio: () => null, enviando: () => false, fallo: () => null, propias: async () => [], sincronizar: async () => undefined } },
    ],
  });
  TestBed.inject(Sesion).usar(tokenDePrueba(rol, '7'));
};
const boton = (raiz: HTMLElement, t: string) => [...raiz.querySelectorAll('button')].find((b) => b.textContent!.includes(t));

describe('«Reubicar aquí» en la ficha', () => {
  async function ficha(rol: string, canal: 'QR' | 'MANUAL', tipo?: string) {
    preparar(rol, tipo);
    const f = TestBed.createComponent(InspeccionPage);
    f.componentRef.setInput('objetoId', ID);
    f.componentRef.setInput('canal', canal);
    if (canal === 'QR') f.componentRef.setInput('firma', 'abc');
    await f.componentInstance.ionViewWillEnter();
    await f.whenStable();
    return f.nativeElement as HTMLElement;
  }

  it('supervisión la ve al escanear el QR y lleva la firma', async () => {
    const raiz = await ficha('SUPERVISOR', 'QR');
    const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    boton(raiz, 'Reubicar aquí')!.click();
    expect(ir).toHaveBeenCalledWith(['/instalacion', ID], { queryParams: { firma: 'abc', nombre: 'OV-0013' } });
  });

  it.each([['TECNICO', 'QR', 'OVITRAMPA'], ['SUPERVISOR', 'MANUAL', 'OVITRAMPA'], ['SUPERVISOR', 'QR', 'VIVIENDA']] as const)(
    'con %s por %s en %s no aparece',
    async (rol, canal, tipo) => {
      expect(boton(await ficha(rol, canal, tipo), 'Reubicar aquí')).toBeUndefined();
    },
  );
});

describe('«Escanear ovitrampa» en Más', () => {
  const mas = async (rol: string) => {
    preparar(rol);
    const f = TestBed.createComponent(AjustesPage);
    await f.whenStable();
    return boton(f.nativeElement, 'Escanear ovitrampa');
  };

  it.each(['SUPERVISOR', 'ADMIN'])('%s tiene la fila y abre el escáner', async (rol) => {
    const fila = await mas(rol);
    const ir = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fila!.click();
    expect(ir).toHaveBeenCalledWith('/escanear');
  });

  it('el técnico ya lo tiene en la barra: no se repite; la ciudadanía tampoco lo ve', async () => {
    expect(await mas('TECNICO')).toBeUndefined();
    TestBed.resetTestingModule();
    expect(await mas('CIUDADANO')).toBeUndefined();
  });
});
