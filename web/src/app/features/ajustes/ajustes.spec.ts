import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { descargas } from '../../core/csv';
import { POR_DEFECTO, Preferencias } from '../../core/preferencias';
import { token } from '../../testing/pruebas';
import { Sesion } from '../../core/sesion';
import { Tema } from '../../core/tema';
import { Ajustes, iniciales } from './ajustes';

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

  it('tiene las seis secciones', () => {
    expect([...el().querySelectorAll('h2')].map((h) => h.textContent!.trim())).toEqual(['Apariencia', 'Mapa', 'Alertas', 'Perfil', 'Mis preferencias', 'Privacidad y acerca de']);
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

  it('«Gráficos 3D» tiene tres opciones, explica la elegida y se guarda', async () => {
    const opciones = [...el().querySelectorAll<HTMLInputElement>('input[name=graficos]')];
    expect(opciones.map((o) => o.closest('label')!.textContent!.trim())).toEqual(['Automático', 'Alta calidad', 'Ligero']);
    expect(opciones.map((o) => o.checked)).toEqual([true, false, false]);
    await pulsar('graficos-ligero');
    expect(valor().graficos).toBe('ligero');
    expect(JSON.parse(localStorage.getItem('vt-panel-preferencias')!).graficos).toBe('ligero');
    expect(texto()).toContain('con los mismos datos');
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

  it('el perfil muestra iniciales, correo y rol en solo lectura', () => {
    const cuenta = el().querySelector('#cuenta')!;
    const correo = TestBed.inject(Sesion).usuario()!.email;
    expect(cuenta.textContent).toContain(correo);
    expect(cuenta.querySelector('.avatar')!.textContent!.trim()).toBe(iniciales(correo));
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

  const importar = async (contenido: string) => {
    const entrada = campo('importar');
    Object.defineProperty(entrada, 'files', { configurable: true, value: [{ text: () => Promise.resolve(contenido) }] });
    entrada.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };

  it('saca hasta dos iniciales de la parte local del correo', () => {
    expect(iniciales('ana.maria.perez@x.test')).toBe('AM');
    expect(iniciales('tecnico@x.test')).toBe('T');
    expect(iniciales('')).toBe('?');
  });

  it('exporta las preferencias y el tema, sin token ni correo', async () => {
    const guardar = vi.spyOn(descargas, 'guardar').mockImplementation(() => {});
    await pulsar('tema-oscuro');
    await pulsar('texto-grande');
    el().querySelector<HTMLButtonElement>('#exportar')!.click();
    const [nombre, contenido, tipo] = guardar.mock.calls[0];
    expect(nombre).toBe('aedex-preferencias.json');
    expect(tipo).toBe('application/json');
    expect(JSON.parse(contenido)).toEqual({ version: '0.1.0', apariencia: 'oscuro', preferencias: { ...POR_DEFECTO, texto: 'grande' } });
    expect(contenido).not.toContain(TestBed.inject(Sesion).token!);
    expect(contenido).not.toContain(TestBed.inject(Sesion).usuario()!.email);
    guardar.mockRestore();
  });

  it('importa solo claves y valores conocidos, y lo dice', async () => {
    const api = TestBed.inject(HttpTestingController);
    await importar(JSON.stringify({ apariencia: 'oscuro', preferencias: { densidad: 'compacta', area: 'leguas', token: 'x', severidades: ['ALTA'] } }));
    expect(valor()).toEqual({ ...POR_DEFECTO, densidad: 'compacta', severidades: ['ALTA'] });
    expect(TestBed.inject(Tema).apariencia()).toBe('oscuro');
    expect(localStorage.getItem('vt-panel-preferencias')).not.toContain('token');
    expect(el().querySelector('[role=status]')!.textContent).toContain('Preferencias importadas');
    api.expectOne((r) => r.urlWithParams.includes('severidad=ALTA'));
  });

  it('un archivo que no sirve no cambia nada y explica por qué', async () => {
    await pulsar('texto-grande');
    for (const malo of ['no es json', '[1,2]', '{"otra":"cosa"}']) {
      await importar(malo);
      expect(el().querySelector('[role=alert]')!.textContent).toContain('no es un archivo de preferencias');
      expect(valor().texto).toBe('grande');
    }
  });
});
