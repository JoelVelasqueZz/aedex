import { Component, booleanAttribute, inject, input } from '@angular/core';
import { esIOS, instalada } from '../core/plataforma-web';
import { VersionWeb } from '../core/version-web';
import { UiBanner } from '../ui';

/**
 * Cómo dejar la app publicada en la pantalla de inicio. No sale en la APK ni si ya está instalada.
 * En iPhone importa además por los datos: Safari puede borrarlos y no los comparte con la app instalada.
 */
@Component({
  selector: 'app-ayuda-instalar',
  imports: [UiBanner],
  template: `
    @if (visible) {
      <ui-banner titulo="Añade AEDEX a tu pantalla de inicio">
        @if (ios) {
          En Safari, toca Compartir y luego «Añadir a pantalla de inicio».
          @if (conPendientes()) {
            Envía antes lo pendiente: no pasa a la app añadida, y Safari puede borrarlo.
          } @else {
            Hazlo antes de guardar registros sin señal: lo que guarda Safari puede borrarse y no pasa a la app añadida.
          }
        } @else {
          En el menú del navegador, elige «Instalar app» o «Añadir a pantalla de inicio».
        }
      </ui-banner>
    }
  `,
  styles: ':host { display: contents; }',
})
export class AyudaInstalar {
  readonly conPendientes = input(false, { transform: booleanAttribute });
  protected readonly ios = esIOS();
  protected readonly visible = inject(VersionWeb).activa && !instalada();
}
