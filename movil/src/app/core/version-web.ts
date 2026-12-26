import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';

/** Pantallas donde recargar perdería lo que se está escribiendo: ahí no se ofrece actualizar. */
export const conFormulario = (url: string): boolean =>
  /^\/(login|registro|inspeccion|instalacion|revision\/[^/?]+|ciudadano\/reportar|ciudadano\/mis-reportes\/(pendiente\/|[^/?]+\/editar))/.test(url);

/** La versión de la app publicada en el navegador. En la APK no hace nada. */
@Injectable({ providedIn: 'root' })
export class VersionWeb {
  private readonly sw = inject(SwUpdate, { optional: true });
  private readonly documento = inject(DOCUMENT);
  /** Es la app publicada: se actualiza sola, no instalando otra APK. */
  readonly activa = !!this.sw?.isEnabled;
  /** Ya está descargada y se aplica al tocar o al volver a abrir; nunca sola, para no cortar un formulario. */
  readonly hayNueva = signal(false);
  /** Se puede cambiar en las pruebas. */
  recargar = (): void => this.documento.defaultView?.location.reload();

  constructor() {
    const sw = this.sw;
    if (!sw?.isEnabled) return;
    sw.versionUpdates.subscribe((e) => {
      if (e.type === 'VERSION_READY') this.hayNueva.set(true);
    });
    // iOS puede borrar parte de lo guardado: recargar lo vuelve a bajar
    sw.unrecoverable.subscribe(() => this.recargar());
    // La app en la pantalla de inicio vuelve de segundo plano sin recargar
    this.documento.addEventListener('visibilitychange', () => {
      if (this.documento.visibilityState === 'visible') void sw.checkForUpdate().catch(() => undefined);
    });
  }

  async aplicar(): Promise<void> {
    if (this.activa) {
      await this.sw!.checkForUpdate().catch(() => false);
      await this.sw!.activateUpdate().catch(() => false);
    }
    this.recargar();
  }
}
