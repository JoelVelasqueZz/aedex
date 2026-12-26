import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Simulado } from '../core/simulado';
import { DENSIDAD, EJEMPLO } from './mapa/ejemplo';
import { Mapa } from './mapa/mapa';
import { Ovitrampas } from './ovitrampas/ovitrampas';

const API = 'http://127.0.0.1:8080/api';

/** El «SIM-» de los códigos se quita solo de la pantalla; buscar funciona con él y sin él. */
describe.each([true, false])('prefijo «SIM-» con la etiqueta en %s', (mostrar) => {
  let vista: ComponentFixture<unknown>;
  let api: HttpTestingController;
  const visto = (codigo: string) => (mostrar ? `SIM-${codigo}` : codigo);
  const el = () => vista.nativeElement as HTMLElement;
  const todos = (s: string) => [...el().querySelectorAll<HTMLElement>(s)];
  const boton = (nombre: string) => todos('button').find((b) => b.textContent!.trim() === nombre)!;
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
    await new Promise((r) => setTimeout(r));
  };
  const crear = async (tipo: Type<unknown>) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(Simulado).usar(mostrar);
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(tipo);
    vista.autoDetectChanges();
    await asentar();
  };
  const escribir = async (texto: string) => {
    const campo = el().querySelector<HTMLInputElement>('#buscar')!;
    campo.value = texto;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    await asentar();
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('solo toca los códigos que empiezan por «SIM-»', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    const s = TestBed.inject(Simulado);
    s.usar(mostrar);
    expect(['SIM-CHILLA-10', 'OV-0001', 'OV-SIM-01'].map((c) => s.codigo(c))).toEqual([visto('CHILLA-10'), 'OV-0001', 'OV-SIM-01']);
  });

  describe('Ovitrampas', () => {
    const trampa = (id: string, nombre: string) => ({
      id, nombre, estado: 'ACTIVO', zona_id: null, ubicacion: { type: 'Point', coordinates: [-79.96, -3.25] }, instalado_en: null, lote_qr_id: null,
    });
    const codigos = () => todos('tbody .abrir').map((b) => b.textContent!.trim());
    beforeEach(async () => {
      await crear(Ovitrampas);
      api.expectOne(`${API}/zonas`).flush([]);
      api.expectOne(`${API}/objetos?tipo=OVITRAMPA`).flush([trampa('t1', 'SIM-CHILLA-01'), trampa('t2', 'SIM-CHILLA-10'), trampa('t3', 'OV-0001')]);
      api.expectOne(`${API}/objetos/lotes`).flush([]);
      await asentar();
    });

    it.each(['SIM-CHILLA-10', 'sim-chilla-10', 'CHILLA-10', ' chilla-10 '])('buscar «%s» encuentra la misma', async (texto) => {
      expect(codigos()).toEqual(['OV-0001', visto('CHILLA-01'), visto('CHILLA-10')]);
      await escribir(texto);
      expect(codigos()).toEqual([visto('CHILLA-10')]);
    });

    it('la ficha, el retiro y el rótulo del mapa usan el código que se ve', async () => {
      await escribir('chilla-10');
      todos('tbody .abrir')[0].click();
      await asentar();
      api.expectOne(`${API}/objetos/t2/movimientos`).flush([]);
      await asentar();
      expect(el().querySelector('[role=dialog] h2')!.textContent!.trim()).toBe(visto('CHILLA-10'));
      boton('Retirar ovitrampa').click();
      await asentar();
      expect(el().querySelector('.confirmar strong')!.textContent).toBe(`¿Retirar ${visto('CHILLA-10')}?`);
      const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      boton('Ver en el mapa').click();
      expect(ir).toHaveBeenCalledWith(['/mapa'], { queryParams: { lat: -3.25, lng: -79.96, etiqueta: visto('CHILLA-10') } });
    });
  });

  describe('Mapa', () => {
    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-25T15:00:00Z') });
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
      await crear(Mapa);
      const pedida = (ruta: string) => api.expectOne((r) => r.urlWithParams.startsWith(`${API}${ruta}`));
      pedida('/notificaciones/umbrales').flush({ media: 20, alta: 50 });
      pedida('/geolab/geojson').flush(JSON.parse(JSON.stringify(EJEMPLO).replaceAll('ovi-0', 'SIM-CENTRO-0')));
      pedida('/geolab/barrios/densidad').flush({ simulado: true, aviso: 'x', datos: DENSIDAD });
      await asentar();
    });

    it.each(['SIM-CENTRO-01', 'sim-centro-01', 'CENTRO-01', 'centro-01'])('buscar «%s» abre su ficha', async (texto) => {
      await escribir(texto);
      boton('Buscar').click();
      await asentar();
      expect(el().querySelector('.buscador [role=alert]')).toBeNull();
      expect(el().querySelector('app-ficha-ovitrampa .sitio')!.getAttribute('title')).toBe(visto('CENTRO-01'));
    });

    it('las sugerencias enseñan el código que se ve', () => {
      const valores = todos('#sugerencias option').map((o) => o.getAttribute('value')!);
      expect(valores).toContain(visto('CENTRO-01'));
      expect(valores.some((v) => v.startsWith('SIM-'))).toBe(mostrar);
    });
  });
});
