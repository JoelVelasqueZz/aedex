export interface DatosSync {
  conectado: boolean;
  /** Con «Solo con Wi-Fi» y datos móviles. */
  esperaWifi: boolean;
  enviando: boolean;
  pendientes: number;
  rechazadas: number;
  fallo: 'envio' | 'rechazo' | null;
  ultimoEnvio: number | null;
  ahora: number;
}

export interface EstadoSync {
  tipo: 'neutro' | 'error' | 'ok';
  icono: string;
  texto: string;
  accion: '' | 'Reintentar' | 'Revisar';
}

/** Cuánto se ve la confirmación de envío. */
export const DURACION_LISTO = 5000;

const inspecciones = (n: number) => `${n} ${n === 1 ? 'inspección' : 'inspecciones'}`;

/** Qué decir sobre la sincronización; null cuando no hay nada que contar. */
export function estadoSync(d: DatosSync): EstadoSync | null {
  if (!d.conectado) {
    const guardadas = d.pendientes === 1 ? 'guardada' : 'guardadas';
    const texto = d.pendientes
      ? `Sin señal. ${inspecciones(d.pendientes)} ${guardadas} en el teléfono.`
      : 'Sin señal. Puedes seguir registrando.';
    return { tipo: 'neutro', icono: 'cloud-offline-outline', texto, accion: '' };
  }
  if (d.esperaWifi && d.pendientes) {
    const guardadas = d.pendientes === 1 ? 'guardada' : 'guardadas';
    return { tipo: 'neutro', icono: 'wifi-outline', texto: `Esperando Wi-Fi. ${inspecciones(d.pendientes)} ${guardadas} en el teléfono.`, accion: '' };
  }
  if (d.enviando) {
    return d.pendientes
      ? { tipo: 'neutro', icono: 'sync-outline', texto: `Enviando ${inspecciones(d.pendientes)}`, accion: '' }
      : null;
  }
  if (d.fallo === 'envio' && d.pendientes) {
    return { tipo: 'error', icono: 'alert-circle', texto: 'No se pudo enviar. Se reintentará solo.', accion: 'Reintentar' };
  }
  if (d.fallo === 'rechazo' && d.rechazadas) {
    const texto = `${inspecciones(d.rechazadas)} ${d.rechazadas === 1 ? 'rechazada' : 'rechazadas'}`;
    return { tipo: 'error', icono: 'alert-circle', texto, accion: 'Revisar' };
  }
  if (d.ultimoEnvio !== null && d.ahora - d.ultimoEnvio < DURACION_LISTO) {
    const hora = new Date(d.ultimoEnvio).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return { tipo: 'ok', icono: 'checkmark-circle', texto: `Todo enviado a las ${hora}`, accion: '' };
  }
  return null;
}

export interface EstadoFranja {
  tipo: 'neutro' | 'pendiente' | 'error' | 'ok';
  icono: string;
  texto: string;
  accion: '' | 'Reintentar' | 'Revisar' | 'Enviar';
}

/** Lo que muestra la franja fija: a diferencia de estadoSync, siempre hay algo que decir. */
export function estadoPermanente(d: DatosSync): EstadoFranja {
  const e = estadoSync(d);
  if (e && e.tipo !== 'ok') return e;
  if (d.rechazadas) {
    const texto = `${inspecciones(d.rechazadas)} ${d.rechazadas === 1 ? 'rechazada' : 'rechazadas'}`;
    return { tipo: 'error', icono: 'alert-circle', texto, accion: 'Revisar' };
  }
  if (d.pendientes) return { tipo: 'pendiente', icono: 'time-outline', texto: `${inspecciones(d.pendientes)} por enviar`, accion: 'Enviar' };
  return e ?? { tipo: 'ok', icono: 'checkmark-circle', texto: 'Todo enviado', accion: '' };
}
