import { DatosSync, estadoFranja } from './estado-sync';

const base: DatosSync = {
  conectado: true, esperaWifi: false, enviando: false, pendientes: 0, rechazadas: 0, fallo: null, ultimoEnvio: null, ahora: 1_000_000,
};
const franja = (cambios: Partial<DatosSync>, tecnico = false) => estadoFranja({ ...base, ...cambios }, tecnico);

describe('estadoFranja: la franja solo aparece cuando hay algo que decir', () => {
  it('con todo enviado y con conexión no se dibuja (no roba altura)', () => {
    expect(franja({})).toBeNull();
    expect(franja({}, true)).toBeNull();
  });

  it('con pendientes, sin conexión o con error sí se dibuja', () => {
    expect(franja({ pendientes: 2 })).toMatchObject({ tipo: 'pendiente', accion: 'Enviar' });
    expect(franja({ conectado: false })).toMatchObject({ tipo: 'neutro' });
    expect(franja({ pendientes: 1, fallo: 'envio' })).toMatchObject({ tipo: 'neutro', accion: 'Reintentar' });
    expect(franja({ rechazadas: 1, fallo: 'rechazo' })).toMatchObject({ tipo: 'error', accion: 'Corregir' });
    expect(franja({ pendientes: 3, enviando: true })).toMatchObject({ icono: 'sync-outline' });
  });

  it('al técnico los pendientes no le dibujan franja (los dice el indicador de la cabecera), pero sí el error y la falta de señal', () => {
    expect(franja({ pendientes: 4 }, true)).toBeNull();
    expect(franja({ pendientes: 1, fallo: 'envio' }, true)).toMatchObject({ tipo: 'neutro', accion: 'Reintentar' });
    expect(franja({ conectado: false, pendientes: 1 }, true)).toMatchObject({ tipo: 'neutro' });
    expect(franja({ rechazadas: 2 }, true)).toMatchObject({ tipo: 'error', accion: 'Corregir' });
  });
});

describe('estadoFranja: un solo aviso de conexión, compacto', () => {
  it('junta «sin conexión» y lo guardado en una línea', () => {
    expect(franja({ ciudadano: true, conectado: false })?.texto).toBe('Sin conexión');
    expect(franja({ ciudadano: true, conectado: false, pendientes: 1 })?.texto).toBe('Sin conexión · 1 reporte guardado');
    expect(franja({ ciudadano: true, conectado: false, pendientes: 3 })?.texto).toBe('Sin conexión · 3 reportes guardados');
    expect(estadoFranja({ ...base, conectado: false, pendientes: 2, ciudadano: false }, true)?.texto).toBe('Sin conexión · 2 inspecciones guardadas');
  });

  it('«lo último guardado» solo se añade cuando la pantalla muestra datos guardados', () => {
    expect(estadoFranja({ ...base, conectado: false, ciudadano: true }, false)?.texto).toBe('Sin conexión');
    expect(estadoFranja({ ...base, conectado: false, ciudadano: true, pendientes: 1 }, false, 'viendo lo último guardado')?.texto)
      .toBe('Sin conexión · 1 reporte guardado · viendo lo último guardado');
  });

  it('sin conexión no lleva acción ni se mezcla con el error de envío', () => {
    const e = franja({ conectado: false, pendientes: 2, fallo: 'envio' });
    expect(e).toMatchObject({ tipo: 'neutro', accion: '' });
    expect(e?.texto).not.toMatch(/No se pudo enviar/);
  });
});
