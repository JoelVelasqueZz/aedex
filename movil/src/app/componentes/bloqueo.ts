import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { ConfigMovilServicio } from '../core/config-movil';
import { UiBoton, UiVacio } from '../ui';

/**
 * Pantalla completa para «Actualización requerida» y «Mantenimiento». Nunca borra nada: lo que
 * esté sin enviar sigue en el teléfono. Solo aparece si el servidor lo pide expresamente.
 */
@Component({
  selector: 'app-bloqueo',
  imports: [DatePipe, UiBoton, UiVacio],
  template: `
    @if (actualizar()) {
      <div class="ui-bloqueo" role="alertdialog" aria-labelledby="bloqueo-titulo">
        <ui-vacio ilustracion="error" titulo="Hace falta actualizar la app" texto="Esta versión ya no es compatible con el servidor. Lo que no hayas enviado sigue guardado en tu teléfono.">
          <p class="ui-suave">Versión instalada {{ config.version }}, mínima {{ config.config().versionMinima }}. Pide la versión nueva al equipo AEDEX.</p>
          <button uiBoton variante="secundario" (click)="reintentar()">Ya la actualicé</button>
        </ui-vacio>
      </div>
    } @else if (mantenimiento().activo) {
      <div class="ui-bloqueo" role="alertdialog" aria-labelledby="bloqueo-titulo">
        <ui-vacio ilustracion="sin-red" titulo="Estamos en mantenimiento" [texto]="mensaje()">
          @if (hasta()) {
            <p class="ui-suave">Vuelve a intentar hacia las {{ hasta() | date: 'HH:mm' }}.</p>
          }
          <p class="ui-suave">Lo que no hayas enviado sigue guardado en tu teléfono.</p>
          <button uiBoton variante="secundario" (click)="reintentar()">Reintentar</button>
        </ui-vacio>
      </div>
    }
  `,
})
export class Bloqueo {
  readonly config = inject(ConfigMovilServicio);
  readonly actualizar = this.config.actualizacionRequerida;
  readonly mantenimiento = this.config.mantenimiento;
  readonly mensaje = computed(() => this.mantenimiento().mensaje || 'Volvemos en un momento.');
  readonly hasta = computed(() => {
    const d = new Date(this.mantenimiento().hasta);
    return Number.isNaN(d.getTime()) ? null : d;
  });

  reintentar(): void {
    void this.config.refrescar();
  }
}
