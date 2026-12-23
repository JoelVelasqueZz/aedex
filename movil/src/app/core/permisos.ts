import { Injectable, signal } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Camera } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';

export type EstadoPermiso = 'concedido' | 'denegado' | 'preguntar' | 'desconocido';

/** Plugin propio de Android (MainActivity): abre la ficha de la app en Ajustes del sistema. */
const AjustesSistema = registerPlugin<{ abrir(): Promise<void>; abrirNotificaciones(): Promise<void> }>('AjustesSistema');

/** Los estados de Capacitor ('granted', 'prompt-with-rationale', 'limited'...) en tres casos. */
export function estadoPermiso(valor: string | undefined): EstadoPermiso {
  if (valor === 'granted' || valor === 'limited') return 'concedido';
  if (valor === 'denied') return 'denegado';
  if (valor === 'prompt' || valor === 'prompt-with-rationale') return 'preguntar';
  return 'desconocido';
}

export const TEXTO_PERMISO: Record<EstadoPermiso, { texto: string; icono: string; clase: string }> = {
  concedido: { texto: 'Permitido', icono: 'checkmark-circle-outline', clase: 'vt-chip--bajo' },
  denegado: { texto: 'Bloqueado', icono: 'alert-circle-outline', clase: 'vt-chip--critico' },
  preguntar: { texto: 'Se pedirá al usarla', icono: 'help-circle-outline', clase: '' },
  desconocido: { texto: 'No se sabe', icono: 'help-circle-outline', clase: '' },
};

/** Estado de los permisos de cámara y ubicación (pantalla Ajustes). */
@Injectable({ providedIn: 'root' })
export class Permisos {
  readonly nativo = Capacitor.isNativePlatform();
  readonly camara = signal<EstadoPermiso>('desconocido');
  readonly ubicacion = signal<EstadoPermiso>('desconocido');

  /** En el navegador puede fallar (no todos dejan consultar la cámara): queda «No se sabe». */
  async revisar(): Promise<void> {
    const [camara, ubicacion] = await Promise.all([
      Camera.checkPermissions().then((p) => p.camera, () => undefined),
      Geolocation.checkPermissions().then((p) => p.location, () => undefined),
    ]);
    this.camara.set(estadoPermiso(camara));
    this.ubicacion.set(estadoPermiso(ubicacion));
  }

  /** Los ajustes de notificaciones de la app (no los de alarmas). Solo en el teléfono. */
  abrirAjustesDeNotificaciones(): Promise<void> {
    return this.nativo ? AjustesSistema.abrirNotificaciones() : Promise.resolve();
  }

  /** Solo en el teléfono; en el navegador los permisos se cambian en los ajustes del sitio. */
  abrirAjustesDelSistema(): Promise<void> {
    return this.nativo ? AjustesSistema.abrir() : Promise.resolve();
  }
}
