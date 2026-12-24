import { CANTONES } from '../core/canton';
import { Reporte, TEXTO_ESTADO, TEXTO_MOTIVO, TIPOS_CRIADERO, datosReporte, pasosDeEstado } from './reporte';
import { cuerpoCorreccion } from './corregir';

describe('línea de estados de un reporte', () => {
  const resumen = (e?: Parameters<typeof pasosDeEstado>[0]) => pasosDeEstado(e).map((p) => `${p.texto}:${p.hecho ? 'x' : '-'}${p.actual ? '*' : ''}`);

  it('cada estado marca hasta dónde llegó', () => {
    expect(resumen('RECIBIDO')).toEqual(['Recibido:x*', 'En revisión:-', 'Atendido:-']);
    expect(resumen('EN_REVISION')).toEqual(['Recibido:x', 'En revisión:x*', 'Atendido:-']);
    expect(resumen('ATENDIDO')).toEqual(['Recibido:x', 'En revisión:x', 'Atendido:x*']);
    expect(resumen('DESCARTADO')).toEqual(['Recibido:x', 'En revisión:x', 'Descartado:x*']);
    expect(resumen('POR_CORREGIR')).toEqual(['Recibido:x', 'En revisión:x', 'Por corregir:x*']);
  });

  it('un reporte anterior a la revisión, sin estado, está recibido', () => {
    expect(resumen(undefined)).toEqual(resumen('RECIBIDO'));
  });

  it('hay un texto para cada estado y para cada motivo que acepta el servidor', () => {
    expect(Object.keys(TEXTO_ESTADO).sort()).toEqual(['ANULADO', 'ATENDIDO', 'DESCARTADO', 'EN_REVISION', 'POR_CORREGIR', 'RECIBIDO']);
    // Los mismos ocho motivos de ms3 (MOTIVOS_POR_ESTADO)
    expect(Object.keys(TEXTO_MOTIVO).sort()).toEqual([
      'DUPLICADO', 'FOTO_NO_CLARA', 'FUERA_DE_EL_ORO', 'NO_ES_CRIADERO', 'RESUELTO_POR_EL_HOGAR', 'TIPO_NO_COINCIDE', 'UBICACION_DUDOSA', 'VISITADO',
    ]);
  });
});

describe('datos del reporte', () => {
  const lugar = { lat: -3.258149, lng: -79.955451 };

  it('sin opciones queda como antes: solo tipo y zona aproximada', () => {
    expect(datosReporte('id1', 'TANQUE', lugar)).toEqual({ id: 'id1', tipo_criadero: 'TANQUE', ubicacion: { lat: -3.258, lng: -79.955 } });
  });

  it('manda el cantón elegido y «no publicar mi foto» solo cuando se decide', () => {
    expect(datosReporte('id1', 'TANQUE', lugar, { canton: 'Pasaje' })).toMatchObject({ canton: 'Pasaje' });
    expect(datosReporte('id1', 'TANQUE', lugar, { canton: null, publicarFoto: undefined })).not.toHaveProperty('canton');
    expect(datosReporte('id1', 'TANQUE', lugar, { publicarFoto: false })).toMatchObject({ publicar_foto: false });
    expect(datosReporte('id1', 'TANQUE', lugar, { publicarFoto: true })).not.toHaveProperty('publicar_foto');
  });

  it('la lista de tipos y de cantones es la que valida el servidor', () => {
    expect(TIPOS_CRIADERO.map((t) => t.valor)).toHaveLength(7);
    expect(CANTONES).toHaveLength(14);
  });
});

describe('corrección de un reporte devuelto', () => {
  const r: Reporte = {
    id: 'r1', tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 }, tiene_foto: true, simulado: false,
    creado_en: '2026-12-10T10:00:00Z', estado: 'POR_CORREGIR', motivo: 'TIPO_NO_COINCIDE', canton: 'Machala', publicar_foto: false,
  };

  it('el PUT lleva el reporte completo, con el tipo cambiado y la misma zona', () => {
    expect(cuerpoCorreccion(r, { tipo: 'TANQUE', ubicar: false })).toEqual({
      tipo_criadero: 'TANQUE', ubicacion: { lat: -3.258, lng: -79.955 }, canton: 'Machala', publicar_foto: false,
    });
  });

  it('con «usar mi ubicación» toma la nueva, ya aproximada', () => {
    expect(cuerpoCorreccion(r, { tipo: 'LLANTA', ubicar: true }, { lat: -3.3, lng: -79.9 }).ubicacion).toEqual({ lat: -3.3, lng: -79.9 });
    // Si no se pudo medir, se queda la que tenía
    expect(cuerpoCorreccion(r, { tipo: 'LLANTA', ubicar: true }).ubicacion).toEqual(r.ubicacion);
  });
});
