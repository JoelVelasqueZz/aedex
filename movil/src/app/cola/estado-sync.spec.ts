import { DURACION_LISTO, DatosSync, estadoPermanente, estadoSync } from './estado-sync';

const base: DatosSync = {
  conectado: true, esperaWifi: false, enviando: false, pendientes: 0, rechazadas: 0, fallo: null, ultimoEnvio: null, ahora: 1_000_000,
};
const de = (cambios: Partial<DatosSync>) => estadoSync({ ...base, ...cambios });

describe('estadoSync', () => {
  it('no muestra nada cuando todo está normal', () => expect(de({})).toBeNull());

  it('sin señal es un aviso neutro, no un error', () => {
    expect(de({ conectado: false })).toMatchObject({ tipo: 'neutro', texto: 'Sin señal. Puedes seguir registrando.', accion: '' });
    expect(de({ conectado: false, pendientes: 1 })?.texto).toBe('Sin señal. 1 inspección guardada en el teléfono.');
    expect(de({ conectado: false, pendientes: 3, fallo: 'envio' })).toMatchObject({
      tipo: 'neutro', texto: 'Sin señal. 3 inspecciones guardadas en el teléfono.',
    });
  });

  it('con «Solo con Wi-Fi» y datos móviles explica que espera, sin error', () => {
    expect(de({ esperaWifi: true, pendientes: 2, fallo: 'envio' })).toMatchObject({
      tipo: 'neutro', icono: 'wifi-outline', texto: 'Esperando Wi-Fi. 2 inspecciones guardadas en el teléfono.', accion: '',
    });
    expect(de({ esperaWifi: true })).toBeNull();
  });

  it('mientras envía lo dice; con la cola vacía no parpadea', () => {
    expect(de({ enviando: true, pendientes: 2 })?.texto).toBe('Enviando 2 inspecciones');
    expect(de({ enviando: true })).toBeNull();
  });

  it('un envío fallido se puede reintentar', () => {
    expect(de({ fallo: 'envio', pendientes: 1 })).toMatchObject({ tipo: 'neutro', accion: 'Reintentar' });
    expect(de({ fallo: 'envio' })).toBeNull();
  });

  it('un rechazo lleva a revisar', () => {
    expect(de({ fallo: 'rechazo', rechazadas: 1 })).toMatchObject({ tipo: 'error', texto: '1 inspección rechazada', accion: 'Corregir' });
    expect(de({ fallo: 'rechazo' })).toBeNull();
  });

  it('confirma el envío con la hora y se quita solo', () => {
    const ultimoEnvio = new Date(2026, 11, 13, 9, 5).getTime();
    expect(de({ ultimoEnvio, ahora: ultimoEnvio + 100 })).toMatchObject({ tipo: 'ok', texto: 'Todo enviado a las 09:05' });
    expect(de({ ultimoEnvio, ahora: ultimoEnvio + DURACION_LISTO })).toBeNull();
  });
});

describe('estadoPermanente: la franja siempre dice algo', () => {
  const base: DatosSync = {
    conectado: true, esperaWifi: false, enviando: false, pendientes: 0, rechazadas: 0, fallo: null, ultimoEnvio: null, ahora: 0,
  };

  it('sin nada que enviar dice «Todo enviado»', () => {
    expect(estadoPermanente(base)).toMatchObject({ tipo: 'ok', texto: 'Todo enviado', accion: '' });
  });

  it('con inspecciones en cola sin enviar muestra el contador y permite enviar', () => {
    expect(estadoPermanente({ ...base, pendientes: 2 })).toMatchObject({
      tipo: 'pendiente', texto: '2 inspecciones por enviar', accion: 'Enviar',
    });
  });

  it('con rechazadas pide revisarlas aunque el último intento no sea un rechazo', () => {
    expect(estadoPermanente({ ...base, rechazadas: 1 })).toMatchObject({
      tipo: 'error', texto: '1 inspección rechazada', accion: 'Corregir',
    });
  });

  it('sin señal manda sobre lo demás', () => {
    expect(estadoPermanente({ ...base, conectado: false, rechazadas: 1 }).icono).toBe('cloud-offline-outline');
  });
});

describe('estadoSync del ciudadano', () => {
  it('habla de reportes y explica el límite del día', () => {
    expect(de({ ciudadano: true, conectado: false, pendientes: 2 })?.texto).toBe('Sin señal. 2 reportes guardados en el teléfono.');
    expect(de({ ciudadano: true, fallo: 'rechazo', rechazadas: 1 })?.texto).toBe('1 reporte rechazado');
    expect(de({ ciudadano: true, fallo: 'limite', pendientes: 1 })).toMatchObject({
      tipo: 'neutro', texto: 'Llegaste al límite de reportes de hoy. Se enviará mañana.', accion: '',
    });
    expect(estadoPermanente({ ...base, ciudadano: true, pendientes: 1 }).texto).toBe('1 reporte por enviar');
  });
});
