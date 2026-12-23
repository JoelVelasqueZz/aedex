import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircle, checkmarkCircle, cloudOfflineOutline, timeOutline } from 'ionicons/icons';
import { Sincronizador } from '../cola/sincronizador';
import { Red } from '../core/red';

/**
 * Indicador pequeño y permanente de la cabecera del técnico: cuántas inspecciones faltan por
 * enviar. No ocupa altura (a diferencia de la franja) y lleva a la cola. Color e icono nunca
 * van solos: siempre hay número o texto.
 */
@Component({
  selector: 'app-indicador-pendientes',
  imports: [IonIcon],
  styles: `
    :host { display: inline-flex; }
    button { display: inline-flex; align-items: center; min-width: var(--tactil); min-height: var(--tactil); padding: 0; border: 0; background: transparent; cursor: pointer; }
  `,
  template: `
    <button type="button" (click)="abrir()" [attr.aria-label]="etiqueta()">
      <span class="ui-chip ui-chip--{{ estado().tono }}">
        <ion-icon [name]="estado().icono" aria-hidden="true" />
        {{ estado().texto }}
      </span>
    </button>
  `,
})
export class IndicadorPendientes {
  private readonly cola = inject(Sincronizador);
  private readonly red = inject(Red);
  private readonly router = inject(Router);

  protected readonly estado = computed(() => {
    const rechazadas = this.cola.rechazadas();
    const pendientes = this.cola.pendientes();
    if (rechazadas) return { tono: 'peligro', icono: 'alert-circle', texto: `${rechazadas}`, detalle: `${rechazadas} rechazadas` };
    if (pendientes) return { tono: 'aviso', icono: 'time-outline', texto: `${pendientes}`, detalle: `${pendientes} por enviar` };
    if (!this.red.conectado()) return { tono: 'neutro', icono: 'cloud-offline-outline', texto: '0', detalle: 'Sin señal, nada por enviar' };
    return { tono: 'ok', icono: 'checkmark-circle', texto: 'Todo enviado', detalle: 'Nada por enviar' };
  });

  protected readonly etiqueta = computed(() => `Cola de envío: ${this.estado().detalle}. Abrir la cola`);

  constructor() {
    addIcons({ alertCircle, checkmarkCircle, cloudOfflineOutline, timeOutline });
  }

  protected abrir(): void {
    void this.router.navigateByUrl('/pendientes');
  }
}
