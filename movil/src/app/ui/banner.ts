import { Component, computed, input, output } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, checkmarkCircleOutline, cloudOffline, informationCircleOutline, warningOutline } from 'ionicons/icons';

export type TonoBanner = 'info' | 'ok' | 'alerta' | 'error' | 'sinred';

const ICONOS: Record<TonoBanner, string> = {
  info: 'information-circle-outline',
  ok: 'checkmark-circle-outline',
  alerta: 'warning-outline',
  error: 'alert-circle-outline',
  sinred: 'cloud-offline',
};

/** Aviso en línea: icono, texto y, si hace falta, una acción. Lleva rol de alerta solo si es un error. */
@Component({
  selector: 'ui-banner',
  imports: [IonIcon],
  template: `
    <ion-icon [name]="icono()" aria-hidden="true" />
    <span class="ui-banner__texto">
      @if (titulo()) {
        <strong>{{ titulo() }}</strong>
      }
      <span><ng-content /></span>
    </span>
    @if (accion()) {
      <button type="button" class="ui-banner__accion" (click)="accionar.emit()">{{ accion() }}</button>
    }
  `,
  host: { '[class]': 'clases()', '[attr.role]': "tono() === 'error' ? 'alert' : 'status'" },
})
export class UiBanner {
  readonly tono = input<TonoBanner>('info');
  readonly titulo = input('');
  readonly accion = input('');
  readonly accionar = output<void>();

  protected readonly icono = computed(() => ICONOS[this.tono()]);
  protected readonly clases = computed(() => `ui-banner ui-banner--${this.tono()}`);

  constructor() {
    addIcons({ alertCircleOutline, checkmarkCircleOutline, cloudOffline, informationCircleOutline, warningOutline });
  }
}
