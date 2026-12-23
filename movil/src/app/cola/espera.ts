import { Signal, computed, inject } from '@angular/core';
import { Ajustes } from '../core/ajustes';
import { Red } from '../core/red';
import { Sincronizador } from './sincronizador';

/** Por qué algo guardado no ha salido todavía y si hace falta hacer algo. La misma frase en Cola y en Mis reportes. */
export function motivoEspera(hayAlgo: Signal<boolean>): Signal<string> {
  const [red, ajustes, sincronizador] = [inject(Red), inject(Ajustes), inject(Sincronizador)];
  return computed(() => {
    if (!hayAlgo()) return '';
    if (sincronizador.enviando()) return 'Enviando…';
    if (!red.conectado()) return 'No hay conexión. Se enviará solo al volver la señal.';
    if (!ajustes.envioAutomatico()) return 'El envío automático está apagado: se envía cuando toques el botón.';
    if (red.enEsperaDeWifi()) return 'Esperando Wi-Fi. Si no quieres esperar, envía ahora con tus datos móviles.';
    if (sincronizador.fallo() === 'envio') return 'El último intento no salió. Se reintentará solo.';
    return 'Se enviará solo. No tienes que hacer nada.';
  });
}
