import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiInspecciones } from '../cola/api-inspecciones';
import { DatosInstalacion, Pendiente } from '../cola/cola';
import { Trampas } from '../core/trampas';
import { ApiInstalacion } from './api-instalacion';
import { LimitePrecision } from './precision';

const ID = '9f2c7d10-3b6a-4e58-8d21-5a4c1b7e9f03';
const objeto = { id: ID, nombre: 'OV-0013', tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z1', ubicacion: { type: 'Point', coordinates: [-79.96, -3.26] }, instalado_en: '2026-12-22T10:00:00Z' };
const datos: DatosInstalacion = {
  id: '00000000-0000-4000-8000-000000000001', objeto_id: ID, firma: 'f',
  gps: { lat: -3.26, lng: -79.96, precision: 9 }, capturado_en: '2026-12-22T10:00:00.000Z', capturado_offline: true,
};

describe('API de instalación', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('verificar manda la firma en el cuerpo y guarda el límite recibido', async () => {
    const r = TestBed.inject(ApiInstalacion).verificar(ID, 'f');
    const p = http.expectOne('/api/etiquetas/verificar');
    expect(p.request.body).toEqual({ objeto_id: ID, firma: 'f' });
    p.flush({ valida: true, objeto, precision_max_m: 12 });
    expect((await r).objeto!.nombre).toBe('OV-0013');
    expect(await TestBed.inject(LimitePrecision).leer()).toBe(12);
  });

  it('una instalación de la cola va a su ruta, sin objeto_id en el cuerpo, y la trampa queda en la ruta guardada', async () => {
    const p: Pendiente = { id: datos.id, usuario: '7', nombre: 'Instalación de OV-0013', creado: 1, estado: 'pendiente', intentos: 0, datos };
    const envio = TestBed.inject(ApiInspecciones).enviar(p);
    const peticion = http.expectOne(`/api/objetos/${ID}/instalacion`);
    const { objeto_id, ...cuerpo } = datos;
    expect(peticion.request.body).toEqual(cuerpo);
    peticion.flush(objeto, { status: 201, statusText: 'Created' });
    await envio;
    expect(await TestBed.inject(Trampas).buscar(ID)).toMatchObject({ objeto_id: ID, nombre: 'OV-0013', zona_id: 'z1' });
  });

  it('reubicar cambia el lugar guardado sin duplicar la trampa', async () => {
    const trampas = TestBed.inject(Trampas);
    await trampas.recordar(objeto);
    const envio = TestBed.inject(ApiInstalacion).reubicar(datos);
    http.expectOne(`/api/objetos/${ID}/reubicacion`).flush({ ...objeto, ubicacion: { type: 'Point', coordinates: [-79.9, -3.2] } });
    await envio;
    expect((await trampas.guardadas()).map((t) => t.ubicacion.coordinates)).toEqual([[-79.9, -3.2]]);
  });

  it('un 422 por precisión trae el límite nuevo y se guarda', async () => {
    const envio = TestBed.inject(ApiInstalacion).instalar(datos).catch((e) => e);
    http.expectOne(`/api/objetos/${ID}/instalacion`).flush({ message: 'x', precision_max_m: 8 }, { status: 422, statusText: 'x' });
    expect((await envio).status).toBe(422);
    expect(await TestBed.inject(LimitePrecision).leer()).toBe(8);
  });
});
