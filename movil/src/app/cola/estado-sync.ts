export interface DatosSync {
  conectado: boolean;
  /** Con «Solo con Wi-Fi» y datos móviles. */
  esperaWifi: boolean;
  enviando: boolean;
  pendientes: number;
  rechazadas: number;
  fallo: 'envio' | 'rechazo' | 'limite' | null;
  /** Cambia «inspecciones» por «reportes». */
  ciudadano?: boolean;
  /** Hay instalaciones entre lo guardado: se dice «registros». */
  conInstalaciones?: boolean;
  ultimoEnvio: number | null;
  ahora: number;
}

export interface EstadoSync {
  tipo: 'neutro' | 'error' | 'ok';
  icono: string;
  texto: string;
  accion: '' | 'Reintentar' | 'Corregir';
}

/** Cuánto se ve la confirmación de envío. */
export const DURACION_LISTO = 5000;

const cuantas = (d: DatosSync, n: number) =>
  d.ciudadano
    ? `${n} ${n === 1 ? 'reporte' : 'reportes'}`
    : d.conInstalaciones
      ? `${n} ${n === 1 ? 'registro' : 'registros'}`
      : `${n} ${n === 1 ? 'inspección' : 'inspecciones'}`;
/** «guardada», «rechazados»… según lo que se cuente. */
const concordar = (d: DatosSync, n: number, raiz: string) => raiz + (d.ciudadano || d.conInstalaciones ? 'o' : 'a') + (n === 1 ? '' : 's');

/** Qué decir sobre la sincronización; null cuando no hay nada que contar. */
export function estadoSync(d: DatosSync): EstadoSync | null {
  if (!d.conectado) {
    const texto = d.pendientes
      ? `Sin señal. ${cuantas(d, d.pendientes)} ${concordar(d, d.pendientes, 'guardad')} en el teléfono.`
      : 'Sin señal. Puedes seguir registrando.';
    return { tipo: 'neutro', icono: 'cloud-offline-outline', texto, accion: '' };
  }
  if (d.esperaWifi && d.pendientes) {
    return { tipo: 'neutro', icono: 'wifi-outline', texto: `Esperando Wi-Fi. ${cuantas(d, d.pendientes)} ${concordar(d, d.pendientes, 'guardad')} en el teléfono.`, accion: '' };
  }
  if (d.enviando) {
    return d.pendientes
      ? { tipo: 'neutro', icono: 'sync-outline', texto: `Enviando ${cuantas(d, d.pendientes)}`, accion: '' }
      : null;
  }
  // Rojo solo si la persona tiene que hacer algo: lo rechazado va antes que un reintento
  if (d.fallo && d.rechazadas) {
    const texto = `${cuantas(d, d.rechazadas)} ${concordar(d, d.rechazadas, 'rechazad')}`;
    return { tipo: 'error', icono: 'alert-circle-outline', texto, accion: 'Corregir' };
  }
  if (d.fallo === 'limite' && d.pendientes) {
    return { tipo: 'neutro', icono: 'time-outline', texto: 'Llegaste al límite de reportes de hoy. Se enviará mañana.', accion: '' };
  }
  if (d.fallo === 'envio' && d.pendientes) {
    return { tipo: 'neutro', icono: 'sync-outline', texto: 'No se pudo enviar. Se reintentará solo.', accion: 'Reintentar' };
  }
  if (d.ultimoEnvio !== null && d.ahora - d.ultimoEnvio < DURACION_LISTO) {
    const hora = new Date(d.ultimoEnvio).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return { tipo: 'ok', icono: 'checkmark-circle-outline', texto: `Todo enviado a las ${hora}`, accion: '' };
  }
  return null;
}

export interface EstadoFranja {
  tipo: 'neutro' | 'pendiente' | 'error' | 'ok';
  icono: string;
  texto: string;
  accion: '' | 'Reintentar' | 'Corregir' | 'Enviar';
}

/** Lo que muestra la franja fija: a diferencia de estadoSync, siempre hay algo que decir. */
export function estadoPermanente(d: DatosSync): EstadoFranja {
  const e = estadoSync(d);
  if (e && e.tipo !== 'ok') return e;
  if (d.rechazadas) {
    const texto = `${cuantas(d, d.rechazadas)} ${concordar(d, d.rechazadas, 'rechazad')}`;
    return { tipo: 'error', icono: 'alert-circle-outline', texto, accion: 'Corregir' };
  }
  if (d.pendientes) return { tipo: 'pendiente', icono: 'time-outline', texto: `${cuantas(d, d.pendientes)} por enviar`, accion: 'Enviar' };
  return e ?? { tipo: 'ok', icono: 'checkmark-circle-outline', texto: 'Todo enviado', accion: '' };
}

/**
 * Lo que dibuja la franja: solo cuando hay algo que decir (sin señal, enviando, por enviar o
 * error). Con todo enviado y con conexión no ocupa altura. Al técnico los pendientes se los dice
 * el indicador de la cabecera; la franja le queda para sin señal y errores.
 */
export function estadoFranja(d: DatosSync, tecnico: boolean, nota = ''): EstadoFranja | null {
  // Un solo aviso de conexión, en una línea corta: «Sin conexión · 1 reporte guardado · datos del 20/12»
  if (!d.conectado) {
    const partes = ['Sin conexión'];
    if (d.pendientes) partes.push(`${cuantas(d, d.pendientes)} ${concordar(d, d.pendientes, 'guardad')}`);
    if (nota) partes.push(nota);
    return { tipo: 'neutro', icono: 'cloud-offline-outline', texto: partes.join(' · '), accion: '' };
  }
  const e = estadoPermanente(d);
  if (e.tipo === 'ok') return null;
  if (e.tipo === 'pendiente' && tecnico) return null;
  return e;
}
