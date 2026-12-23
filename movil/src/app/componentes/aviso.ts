import { Component, input, output } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, checkmarkCircleOutline, closeOutline, cloudOfflineOutline, syncOutline, warningOutline, wifiOutline } from 'ionicons/icons';

/** Error o estado: tarjeta con icono y texto. Va dentro de `app-flotantes` para no empujar el contenido. */
@Component({
  selector: 'app-aviso',
  imports: [IonButton, IonIcon],
  template: `
    <div class="vt-aviso vt-aviso--{{ tipo() }}" [attr.role]="tipo() === 'error' ? 'alert' : 'status'">
      <ion-icon [name]="icono()" aria-hidden="true" />
      <span class="texto">{{ texto() }}</span>
      @if (accion()) {
        <ion-button class="accion" fill="clear" (click)="actuar.emit()">{{ accion() }}</ion-button>
      }
      @if (cerrable()) {
        <ion-button class="cerrar" fill="clear" aria-label="Cerrar aviso" (click)="cerrar.emit()">
          <ion-icon slot="icon-only" name="close-outline" aria-hidden="true" />
        </ion-button>
      }
    </div>
  `,
})
export class Aviso {
  readonly tipo = input<'error' | 'alerta' | 'neutro' | 'ok'>('error');
  readonly icono = input('alert-circle-outline');
  readonly texto = input.required<string>();
  readonly accion = input('');
  readonly cerrable = input(false);
  readonly actuar = output<void>();
  readonly cerrar = output<void>();

  constructor() {
    addIcons({ alertCircleOutline, checkmarkCircleOutline, closeOutline, cloudOfflineOutline, syncOutline, warningOutline, wifiOutline });
  }
}
