import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { CONFIG_PREDETERMINADA, ConfigMovilServicio, compararVersiones, normalizarConfig } from './config-movil';

describe('compararVersiones', () => {
  it('compara número a número, no como texto', () => {
    expect(compararVersiones('1.10.0', '1.9.0')).toBe(1);
    expect(compararVersiones('0.1.0', '0.1.0')).toBe(0);
    expect(compararVersiones('0.9', '1.0.0')).toBe(-1);
  });
});

describe('normalizarConfig', () => {
  it('sin nada o con basura devuelve valores que nunca bloquean', () => {
    for (const crudo of [undefined, null, 'x', 5, [], {}]) expect(normalizarConfig(crudo)).toEqual(CONFIG_PREDETERMINADA);
    expect(CONFIG_PREDETERMINADA.mantenimiento.activo).toBe(false);
    expect(CONFIG_PREDETERMINADA.versionMinima).toBe('0.0.0');
    expect(CONFIG_PREDETERMINADA.elNino).toBe('NO');
  });

  it('toma lo válido y descarta lo demás', () => {
    const c = normalizarConfig({
      versionMinima: '0.2.0', versionRecomendada: 'nueva', elNino: 'FUERTE', contacto: 'equipo@example.test',
      mantenimiento: { activo: 'sí', mensaje: 'Volvemos pronto', hasta: '2026-12-20T22:00:00Z' },
    });
    expect(c).toMatchObject({ versionMinima: '0.2.0', versionRecomendada: '0.0.0', elNino: 'FUERTE', contacto: 'equipo@example.test' });
    expect(c.mantenimiento).toEqual({ activo: false, mensaje: 'Volvemos pronto', hasta: '2026-12-20T22:00:00Z' });
  });

  it('El Niño solo acepta NO o FUERTE', () => {
    expect(normalizarConfig({ elNino: 'MODERADO' }).elNino).toBe('NO');
  });
});

describe('ConfigMovilServicio', () => {
  let servicio: ConfigMovilServicio;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(ConfigMovilServicio);
    backend = TestBed.inject(HttpTestingController);
    servicio.version = '0.1.0';
  });

  it('pide /api/config/movil y exige actualizar si la versión instalada es menor a la mínima', async () => {
    await servicio.cargar();
    backend.expectOne('/api/config/movil').flush({ versionMinima: '0.2.0', versionRecomendada: '0.3.0' });
    await vi.waitFor(() => expect(servicio.actualizacionRequerida()).toBe(true));
    expect(servicio.actualizacionSugerida()).toBe(false);
  });

  it('una versión recomendada mayor solo sugiere, no bloquea', async () => {
    await servicio.cargar();
    backend.expectOne('/api/config/movil').flush({ versionMinima: '0.1.0', versionRecomendada: '0.2.0' });
    await vi.waitFor(() => expect(servicio.actualizacionSugerida()).toBe(true));
    expect(servicio.actualizacionRequerida()).toBe(false);
  });

  it('si la ruta falla, la app sigue con lo último guardado y no se bloquea', async () => {
    await Preferences.set({ key: 'config-movil', value: JSON.stringify({ mantenimiento: { activo: true, mensaje: 'x' } }) });
    await servicio.cargar();
    backend.expectOne('/api/config/movil').flush(null, { status: 404, statusText: 'Not Found' });
    await new Promise((r) => setTimeout(r, 0));
    expect(servicio.mantenimiento().activo).toBe(true);
    expect(servicio.actualizacionRequerida()).toBe(false);
  });

  it('sin nada guardado y sin respuesta, no hay mantenimiento ni actualización', async () => {
    await Preferences.remove({ key: 'config-movil' });
    await servicio.cargar();
    backend.expectOne('/api/config/movil').error(new ProgressEvent('error'));
    await new Promise((r) => setTimeout(r, 0));
    expect(servicio.mantenimiento().activo).toBe(false);
    expect(servicio.actualizacionRequerida()).toBe(false);
  });

  it('guarda lo recibido para el próximo arranque', async () => {
    await servicio.cargar();
    backend.expectOne('/api/config/movil').flush({ mantenimiento: { activo: true, mensaje: 'Mantenimiento' } });
    await vi.waitFor(async () => expect((await Preferences.get({ key: 'config-movil' })).value).toContain('Mantenimiento'));
  });
});
