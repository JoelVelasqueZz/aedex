import { cargarConfig } from './config';

const BASE = {
  TAG_DB_PASSWORD: 'x',
  JWT_SECRET: 'clave-jwt-de-prueba-de-al-menos-32-bytes',
  TAG_HMAC_SECRET: 'clave-hmac-de-prueba-de-al-menos-32-bytes',
};

describe('límites de la instalación', () => {
  it('sin variables: 15 m de precisión y 7 días sin conexión', () => {
    expect(cargarConfig(BASE)).toMatchObject({ precisionMaxM: 15, maxDiasOffline: 7 });
  });

  it('una variable vacía equivale a no ponerla', () => {
    expect(cargarConfig({ ...BASE, INSTALACION_PRECISION_MAX_M: '' }).precisionMaxM).toBe(15);
  });

  it('se pueden cambiar por entorno', () => {
    const c = cargarConfig({ ...BASE, INSTALACION_PRECISION_MAX_M: '40', MAX_DIAS_OFFLINE: '3' });
    expect(c).toMatchObject({ precisionMaxM: 40, maxDiasOffline: 3 });
  });

  it.each(['0', '-5', 'quince', 'Infinity'])('no arranca con INSTALACION_PRECISION_MAX_M=%s', (v) => {
    expect(() => cargarConfig({ ...BASE, INSTALACION_PRECISION_MAX_M: v })).toThrow('INSTALACION_PRECISION_MAX_M');
  });
});
