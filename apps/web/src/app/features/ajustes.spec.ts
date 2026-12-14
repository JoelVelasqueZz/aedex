import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Preferencias } from '../core/preferencias';
import { token } from '../core/pruebas';
import { Sesion } from '../core/sesion';
import { Tema } from '../core/tema';
import { Ajustes } from './ajustes';

describe('Ajustes', () => {
  let vista: ComponentFixture<Ajustes>;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = () => el().textContent!.replace(/\s+/g, ' ');
  const campo = <T extends HTMLElement = HTMLInputElement>(id: string) => el().querySelector<T>(`#${id}`)!;
  const valor = () => TestBed.inject(Preferencias).valor();
  const pulsar = async (id: string) => {
    campo(id).click();
    await vista.whenStable();
  };
  const clases = () => document.documentElement.classList;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(Sesion).usar(token());
    vista = TestBed.createComponent(Ajustes);
    await vista.whenStable();
  });

  afterEach(() => {
    TestBed.inject(Sesion).usar(null);
    TestBed.inject(Tema).elegir('sistema');
    localStorage.clear();
    clases().remove('texto-grande', 'compacta', 'sin-animaciones');
  });

  it('tiene las cinco secciones', () => {
    expect([...el().querySelectorAll('h2')].map((h) => h.textContent!.trim())).toEqual(['Apariencia', 'Mapa', 'Alertas', 'Cuenta', 'Privacidad y acerca de']);
  });

  it('cada control tiene su etiqueta', () => {
    for (const c of el().querySelectorAll('input, select')) expect(el().querySelector(`label[for="${c.id}"]`)).toBeTruthy();
  });

  it('la apariencia se aplica al momento y se guarda', async () => {
    await pulsar('tema-oscuro');
    expect(TestBed.inject(Tema).apariencia()).toBe('oscuro');
    await pulsar('texto-grande');
    await pulsar('densidad-compacta');
    await pulsar('sinAnimaciones');
    TestBed.tick();
    expect(valor()).toMatchObject({ texto: 'grande', densidad: 'compacta', sinAnimaciones: true });
    for (const c of ['texto-grande', 'compacta', 'sin-animaciones']) expect(clases().contains(c)).toBe(true);
    expect(JSON.parse(localStorage.getItem('vt-panel-preferencias')!)).toMatchObject({ texto: 'grande' });
  });

  it('guarda las opciones del mapa', async () => {
    await pulsar('mapaBase-oscuro');
    await pulsar('capa-viviendas');
    await pulsar('distancia-km');
    await pulsar('area-ha');
    const canton = campo<HTMLSelectElement>('canton');
    canton.value = 'pasaje';
    canton.dispatchEvent(new Event('change'));
    await vista.whenStable();
    expect(valor()).toMatchObject({ mapaBase: 'oscuro', canton: 'pasaje', distancia: 'km', area: 'ha' });
    expect(valor().capas.viviendas).toBe(true);
  });

  it('guarda sonido y severidades, y vuelve a contar las alertas', async () => {
    const api = TestBed.inject(HttpTestingController);
    await pulsar('sonido');
    await pulsar('severidad-CRITICA');
    expect(valor().sonido).toBe(true);
    expect(valor().severidades).toEqual(['ALTA', 'MEDIA', 'BAJA']);
    api.expectOne((r) => r.urlWithParams.includes('severidad=ALTA')).flush({ items: [], total: 0 });
    api.verify();
    expect(texto()).toContain('contador');
  });

  it('la cuenta es de solo lectura', () => {
    const cuenta = el().querySelector('#cuenta')!;
    expect(cuenta.textContent).toContain(TestBed.inject(Sesion).usuario()!.email);
    expect(cuenta.querySelector('input, select, button')).toBeNull();
  });

  it('avisa de las teselas y muestra versión y licencias', () => {
    expect(texto()).toContain('Stadia Maps');
    expect(texto()).toContain('0.1.0');
    expect(texto()).toContain('Leaflet');
  });

  it('nunca guarda el token', async () => {
    await pulsar('sonido');
    await pulsar('texto-grande');
    const guardado = Object.keys(localStorage).map((k) => localStorage.getItem(k)).join(' ');
    expect(guardado).not.toContain(TestBed.inject(Sesion).token!);
  });
});
