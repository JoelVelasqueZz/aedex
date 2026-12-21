import { Component, input, output } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { vibrarToque } from '../inspeccion/tacto';

export interface Pestana {
  id: string;
  etiqueta: string;
  icono: string;
  /** Icono relleno de la pestaña activa. */
  iconoActivo: string;
  insignia?: number;
}

/** Barra inferior de cuatro pestañas: píldora en la activa, texto siempre visible. */
@Component({
  selector: 'ui-pestanas',
  imports: [IonIcon],
  template: `
    <nav class="ui-pestanas" aria-label="Secciones">
      @for (p of pestanas(); track p.id) {
        <button type="button" class="ui-pestana" [attr.aria-current]="p.id === activa() ? 'page' : null" (click)="elegir(p.id)">
          <ion-icon [name]="p.id === activa() ? p.iconoActivo : p.icono" aria-hidden="true" />
          {{ p.etiqueta }}
          @if (p.insignia) {
            <span class="ui-pestana__insignia" [attr.aria-label]="p.insignia + ' pendientes'">{{ p.insignia }}</span>
          }
        </button>
      }
    </nav>
  `,
})
export class UiPestanas {
  readonly pestanas = input.required<Pestana[]>();
  readonly activa = input.required<string>();
  readonly elegida = output<string>();

  protected elegir(id: string): void {
    if (id !== this.activa()) void vibrarToque();
    this.elegida.emit(id);
  }
}
