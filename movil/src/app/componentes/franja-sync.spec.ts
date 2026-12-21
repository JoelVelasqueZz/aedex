import { muestraDatosGuardados } from './franja-sync';

describe('muestraDatosGuardados', () => {
  it('Inicio, Hoy y la supervisión muestran datos guardados', () => {
    for (const r of ['/ciudadano/inicio', '/ruta', '/revision', '/metricas', '/ruta?x=1', '/revision/abc']) expect(muestraDatosGuardados(r)).toBe(true);
  });

  it('Reportar y los formularios no: ahí no hay datos guardados que mostrar', () => {
    for (const r of ['/ciudadano/reportar', '/ciudadano/mis-reportes', '/pendientes', '/escanear', '/inspeccion/abc', '/rutaextra']) expect(muestraDatosGuardados(r)).toBe(false);
  });
});
