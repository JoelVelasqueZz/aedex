import { Component, booleanAttribute, input, model } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { vibrarToque } from '../inspeccion/tacto';

export interface OpcionSegmento {
  valor: string;
  etiqueta: string;
  icono?: string;
}

/** Selector de una opción entre pocas (tema, tamaño de letra): reemplaza al desplegable. */
@Component({
  selector: 'ui-segmentos',
  imports: [IonIcon],
  template: `
    <div class="ui-segmentos" [class.ui-segmentos--lineas]="lineas()" role="radiogroup" [attr.aria-label]="etiqueta()">
      @for (o of opciones(); track o.valor) {
        <button type="button" role="radio" class="ui-segmentos__opcion" [attr.aria-checked]="valor() === o.valor" (click)="elegir(o.valor, $event)">
          @if (o.icono) {
            <ion-icon [name]="o.icono" aria-hidden="true" />
          }
          {{ o.etiqueta }}
        </button>
      }
    </div>
  `,
})
export class UiSegmentos {
  readonly opciones = input.required<OpcionSegmento[]>();
  readonly etiqueta = input('');
  /** Para filtrar una lista: palabras en una línea, con la elegida subrayada. */
  readonly lineas = input(false, { transform: booleanAttribute });
  readonly valor = model('');

  protected elegir(v: string, e: Event): void {
    // En la fila que se desliza, la elegida queda entera a la vista
    if (this.lineas()) (e.currentTarget as HTMLElement).scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    if (v === this.valor()) return;
    this.valor.set(v);
    void vibrarToque();
  }
}
