import { cuerpoCorreccion } from './corregir';
import { Reporte, datosReporte } from './reporte';

const ubic = { lat: -3.2581234, lng: -79.9554321 };
const reporte = (extra: Partial<Reporte> = {}): Reporte =>
  ({ id: 'r', tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 }, tiene_foto: false, simulado: true, creado_en: '2026-12-21T00:00:00Z', ...extra }) as Reporte;

describe('ubicacion_aproximada en lo que se envía', () => {
  it('solo viaja cuando es true: con GPS el cuerpo queda como siempre', () => {
    expect(datosReporte('id', 'TANQUE', ubic, { ubicacionAproximada: true })).toMatchObject({ ubicacion_aproximada: true });
    for (const opciones of [{}, { ubicacionAproximada: false }]) {
      expect('ubicacion_aproximada' in datosReporte('id', 'TANQUE', ubic, opciones)).toBe(false);
    }
  });

  it('al corregir sin volver a ubicar se conserva la marca; con ubicación nueva de GPS se quita', () => {
    const r = reporte({ ubicacion_aproximada: true });
    expect(cuerpoCorreccion(r, { tipo: 'TANQUE', ubicar: false })).toMatchObject({ ubicacion_aproximada: true });
    expect(cuerpoCorreccion(r, { tipo: 'TANQUE', ubicar: true })).toMatchObject({ ubicacion_aproximada: true }); // el GPS falló: se queda la anterior
    expect('ubicacion_aproximada' in cuerpoCorreccion(r, { tipo: 'TANQUE', ubicar: true }, { lat: -3.3, lng: -79.9 })).toBe(false);
  });

  it('un reporte medido con GPS no gana el campo al corregirlo', () => {
    expect('ubicacion_aproximada' in cuerpoCorreccion(reporte(), { tipo: 'TANQUE', ubicar: false })).toBe(false);
  });
});
