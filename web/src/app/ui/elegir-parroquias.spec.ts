import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LISTA_PARROQUIAS } from '../testing/parroquias';
import { ElegirParroquias } from './elegir-parroquias';

describe('Elegir parroquias', () => {
  let vista: ComponentFixture<ElegirParroquias>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();
  const casilla = (nombre: string) => [...el().querySelectorAll('label')].find((l) => texto(l) === nombre)!.querySelector('input')!;
  const canton = (nombre: string) => [...el().querySelectorAll('details')].find((d) => texto(d.querySelector('summary')!).startsWith(nombre))!;
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  const crear = async (seleccion: string[] = []) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(ElegirParroquias);
    vista.componentRef.setInput('seleccion', seleccion);
    vista.autoDetectChanges();
    await asentar();
  };
  const pedida = () => api.expectOne((r) => r.url.endsWith('/api/parroquias'));
  const llegar = async () => {
    pedida().flush({ fuentes: {}, parroquias: LISTA_PARROQUIAS });
    await asentar();
  };
  const pulsar = async (nombre: string) => {
    casilla(nombre).click();
    await asentar();
  };
  afterEach(() => api.verify());

  it('agrupa por cantón y abre solo donde ya hay elegidas', async () => {
    await crear(['070154']);
    await llegar();
    expect([...el().querySelectorAll('summary')].map(texto)).toEqual(['Machala 1 elegida', 'Pasaje']);
    expect(canton('Machala').open).toBe(true);
    expect(canton('Pasaje').open).toBe(false);
    expect(casilla('El Retiro').checked).toBe(true);
  });

  it('marca y desmarca, sin cerrar el cantón al quitar la última', async () => {
    await crear(['070154']);
    await llegar();
    await pulsar('El Retiro');
    expect(vista.componentInstance.seleccion()).toEqual([]);
    expect(canton('Machala').open).toBe(true);
    await pulsar('Puerto Bolívar');
    await pulsar('El Retiro');
    expect(vista.componentInstance.seleccion()).toEqual(['070154', 'U-0701-PB']);
  });

  it('la cabecera entera sustituye a sus urbanas', async () => {
    await crear(['U-0701-PB']);
    await llegar();
    await pulsar('Machala, toda la cabecera');
    expect(vista.componentInstance.seleccion()).toEqual(['070150']);
    expect(casilla('Puerto Bolívar').checked).toBe(true);
    expect(casilla('Puerto Bolívar').disabled).toBe(true);
    await pulsar('Machala, toda la cabecera');
    expect(casilla('Puerto Bolívar').checked).toBe(false);
    expect(casilla('Puerto Bolívar').disabled).toBe(false);
  });

  it('si no se pueden cargar, se reintenta', async () => {
    await crear();
    pedida().flush({}, { status: 503, statusText: 'x' });
    await asentar();
    expect(texto(el())).toContain('No se pudieron cargar las parroquias');
    el().querySelector('button')!.click();
    await asentar();
    await llegar();
    expect(el().querySelectorAll('details')).toHaveLength(2);
  });
});
