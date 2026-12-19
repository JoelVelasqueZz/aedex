import { TIPOS_CRIADERO, aproximar, datosReporte } from './reporte';

describe('reporte ciudadano', () => {
  it('redondea la ubicación a ~100 m antes de guardarla en el teléfono', () => {
    expect(aproximar({ lat: -3.258149, lng: -79.955451, precision: 6 })).toEqual({ lat: -3.258, lng: -79.955 });
  });

  it('arma los datos solo con tipo y ubicación aproximada', () => {
    expect(datosReporte('r1', 'LLANTA', { lat: -3.258149, lng: -79.955451 })).toEqual({
      id: 'r1', tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 },
    });
  });

  it('usa la misma lista cerrada que el servidor', () => {
    expect(TIPOS_CRIADERO.map((t) => t.valor)).toEqual([
      'LLANTA', 'TANQUE', 'RECIPIENTE', 'MACETA_O_FLORERO', 'BOTELLA_O_LATA', 'CANALETA', 'OTRO',
    ]);
  });
});
