import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, timeOutline } from 'ionicons/icons';
import { Sincronizador } from '../cola/sincronizador';
import { Red } from '../core/red';

/**
 * Aviso pequeño de la cabecera del técnico: cuántas inspecciones faltan por enviar, y lleva a la cola. Si no hay
 * nada pendiente, o sin conexión (ya lo cuenta la franja de abajo), no se dibuja. Color e icono nunca van solos: siempre hay número o texto.
 */
@Component({
  selector: 'app-indicador-pendientes',
  imports: [IonIcon],
  styles: `
    :host { display: inline-flex; }
    button { display: inline-flex; align-items: center; min-width: var(--tactil); min-height: var(--tactil); padding: 0; border: 0; background: transparent; cursor: pointer; }
  `,
  template: `
    @if (estado(); as e) {
      <button type="button" (click)="abrir()" [attr.aria-label]="'Cola de envío: ' + e.texto + '. Abrir la cola'">
        <span class="ui-chip ui-chip--{{ e.tono }}"><ion-icon [name]="e.icono" aria-hidden="true" />{{ e.texto }}</span>
      </button>
    }
  `,
})
export class IndicadorPendientes {
  private readonly cola = inject(Sincronizador);
  private readonly red = inject(Red);
  private readonly router = inject(Router);

  protected readonly estado = computed(() => {
    const rechazadas = this.cola.rechazadas();
    const pendientes = this.cola.pendientes();
    if (rechazadas) return { tono: 'peligro', icono: 'alert-circle-outline', texto: rechazadas === 1 ? '1 rechazada' : `${rechazadas} rechazadas` };
    if (pendientes && this.red.conectado()) return { tono: 'neutro', icono: 'time-outline', texto: `${pendientes} por enviar` };
    return null;
  });

  constructor() {
    addIcons({ alertCircleOutline, timeOutline });
  }

  protected abrir(): void {
    void this.router.navigateByUrl('/pendientes');
  }
}
