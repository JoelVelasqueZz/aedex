import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiInspecciones } from './api-inspecciones';
import { Pendiente } from './cola';

describe('api de inspecciones y reportes', () => {
  it('un reporte va a /reportes con una sola foto', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const datos = { id: 'r1', tipo_criadero: 'TANQUE' as const, ubicacion: { lat: -3.258, lng: -79.955 } };
    const p: Pendiente = {
      id: 'r1', usuario: '9', nombre: 'Tanque', creado: 1, estado: 'pendiente', intentos: 0, datos,
      fotos: [{ bytes: new Uint8Array([0xff, 0xd8, 0xff]).buffer, tipo: 'image/jpeg' }],
    };
    const envio = TestBed.inject(ApiInspecciones).enviar(p);
    const peticion = TestBed.inject(HttpTestingController).expectOne('/api/inspecciones/reportes');
    const cuerpo = peticion.request.body as FormData;
    expect(JSON.parse(cuerpo.get('datos') as string)).toEqual(datos);
    expect(cuerpo.getAll('foto')).toHaveLength(1);
    expect(cuerpo.has('fotos')).toBe(false);
    peticion.flush({});
    await envio;
  });
});
