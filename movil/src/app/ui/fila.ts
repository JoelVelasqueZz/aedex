import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, Component, computed, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForward } from 'ionicons/icons';

/** Fila de una lista: icono, título, detalle y, a la derecha, un valor o la flecha. */
@Component({
  selector: 'ui-fila',
  imports: [IonIcon, NgTemplateOutlet],
  styles: ':host { display: contents; }',
  template: `
    @if (enlace()) {
      <button type="button" class="ui-fila"><ng-container *ngTemplateOutlet="cuerpo" /></button>
    } @else {
      <div class="ui-fila"><ng-container *ngTemplateOutlet="cuerpo" /></div>
    }
    <ng-template #cuerpo>
      @if (icono()) {
        <span class="ui-fila__icono {{ claseTono() }}"><ion-icon [name]="icono()" aria-hidden="true" /></span>
      }
      <span class="ui-fila__texto">
        <span class="ui-fila__titulo">{{ titulo() }}</span>
        @if (detalle()) {
          <span class="ui-fila__detalle">{{ detalle() }}</span>
        }
      </span>
      @if (valor()) {
        <span class="ui-fila__valor">{{ valor() }}</span>
      }
      @if (enlace()) {
        <ion-icon class="ui-fila__flecha" name="chevron-forward" aria-hidden="true" />
      }
    </ng-template>
  `,
})
export class UiFila {
  readonly icono = input('');
  readonly titulo = input.required<string>();
  readonly detalle = input('');
  readonly valor = input('');
  /** Con flecha y como botón: lleva a otra pantalla. */
  readonly enlace = input(false, { transform: booleanAttribute });
  readonly tono = input<'acento' | 'aviso' | 'peligro'>('acento');

  protected readonly claseTono = computed(() => (this.tono() === 'acento' ? '' : `ui-fila__icono--${this.tono()}`));

  constructor() {
    addIcons({ chevronForward });
  }
}
