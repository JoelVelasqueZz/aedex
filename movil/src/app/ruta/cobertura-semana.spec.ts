import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Demo } from '../core/demo/demo';
import { Simulado } from '../core/simulado';
import { CoberturaSemana } from './cobertura-semana';

const URL = '/api/trampas/cobertura';
const total = (activas: number, visitadas: number) => ({
  total: { activas, visitadas, porcentaje: activas ? Math.round((visitadas / activas) * 1000) / 10 : null },
});

describe('cobertura semanal en «Hoy»', () => {
  let vista: ComponentFixture<CoberturaSemana>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = () => el().textContent!.replace(/\s+/g, ' ').trim();
  const crear = (mostrar = true, demo = false) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(Simulado).usar(mostrar);
    TestBed.inject(Demo).datos.set(demo);
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(CoberturaSemana);
  };
  const cargar = async (responder: () => void) => {
    const carga = vista.componentInstance.cargar();
    responder();
    await carga;
    await vista.whenStable();
  };

  it('dice cuántas ovitrampas se visitaron esta semana', async () => {
    crear();
    await cargar(() => api.expectOne(URL).flush(total(5, 3)));
    expect(texto()).toContain('Esta semana: 3 de 5 ovitrampas visitadas (60 %)');
  });

  it.each([total(5, 0), total(0, 0)])('sin visitas lo dice sin tono de error (%j)', async (cuerpo) => {
    crear();
    await cargar(() => api.expectOne(URL).flush(cuerpo));
    expect(texto()).toContain('Aún no hay ovitrampas visitadas esta semana');
    expect(el().querySelector('[role=alert], app-aviso, .vt-chip--critico')).toBeNull();
    expect(texto()).not.toContain('0 %');
  });

  it.each([true, false])('el chip SIMULADO sigue al interruptor en %s', async (mostrar) => {
    crear(mostrar);
    await cargar(() => api.expectOne(URL).flush(total(5, 3)));
    expect(texto().includes('SIMULADO')).toBe(mostrar);
    expect(texto()).toContain('3 de 5');
  });

  it('sin conexión lo dice y se recupera al volver a cargar', async () => {
    crear();
    await cargar(() => api.expectOne(URL).error(new ProgressEvent('error')));
    expect(texto()).toContain('Sin conexión: no se pudo consultar la cobertura de la semana');
    expect(el().querySelector('[role=alert]')).toBeNull();
    await cargar(() => api.expectOne(URL).flush(total(5, 1)));
    expect(texto()).toContain('1 de 5');
  });

  it('un error del servidor no se confunde con «sin visitas»', async () => {
    crear();
    await cargar(() => api.expectOne(URL).flush({}, { status: 500, statusText: 'x' }));
    expect(texto()).toContain('No se pudo consultar la cobertura de la semana');
    expect(texto()).not.toContain('Aún no hay');
  });

  it('en modo demostración no pide ni muestra nada', async () => {
    crear(true, true);
    await vista.componentInstance.cargar();
    await vista.whenStable();
    api.expectNone(URL);
    expect(texto()).toBe('');
  });
});
