import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { Zonas, nombreZona } from './zonas';

describe('zonas', () => {
  let zonas: Zonas;
  let backend: HttpTestingController;

  beforeEach(async () => {
    await Preferences.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    zonas = TestBed.inject(Zonas);
    backend = TestBed.inject(HttpTestingController);
  });

  const respuesta = [{ id: 'z-centro', nombre: 'Machala Centro', parroquia: 'Machala' }];

  it('descarga los nombres y los guarda para cuando no haya señal', async () => {
    const primera = zonas.cargar();
    backend.expectOne('/api/zonas').flush(respuesta);
    expect(await primera).toEqual({ 'z-centro': 'Machala Centro' });

    const sinRed = zonas.cargar();
    backend.expectOne('/api/zonas').error(new ProgressEvent('error'));
    expect(await sinRed).toEqual({ 'z-centro': 'Machala Centro' });
  });

  it('sin descarga previa devuelve un mapa vacío en vez de fallar', async () => {
    const r = zonas.cargar();
    backend.expectOne('/api/zonas').flush(null, { status: 503, statusText: 'No disponible' });
    expect(await r).toEqual({});
  });

  it('nunca enseña el identificador técnico', () => {
    expect(nombreZona({ 'z-centro': 'Machala Centro' }, 'z-centro')).toBe('Machala Centro');
    expect(nombreZona({}, '5f0c2a9e-7d1b-4f3a-9c1e-000000000000')).toBe('Zona sin nombre');
  });
});
