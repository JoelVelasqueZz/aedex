import { Component, booleanAttribute, computed, inject, input, signal } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { navigateOutline } from 'ionicons/icons';
import { ComoLlegar, posicionValida, textoCoordenadas } from '../core/como-llegar';
import { Posicion } from '../core/geo';
import { UiBanner, UiBoton, VarianteBoton } from '../ui';

/**
 * «Cómo llegar» hacia unas coordenadas: el botón grande es la acción y las coordenadas quedan como
 * texto secundario. Si el destino no es válido, no dibuja nada. En el teléfono añade «Abrir en otra
 * app de mapas», que deja elegir cuál. Con `discreto` todo va como texto, para donde lo principal es otra cosa.
 */
@Component({
  selector: 'app-como-llegar',
  imports: [IonIcon, UiBanner, UiBoton],
  styles: `
    :host { display: grid; gap: var(--espacio-2); }
    .coordenadas { margin: 0; overflow-wrap: anywhere; }
    .coordenadas span { display: inline-block; }
    /* El texto del enlace arranca en el margen, como lo de encima */
    .enlaces { display: flex; flex-wrap: wrap; gap: 0 var(--espacio-2); margin-inline-start: calc(-1 * var(--espacio-3)); }
  `,
  template: `
    @if (valido()) {
      @if (!discreto()) {
        <button uiBoton principal [variante]="variante()" type="button" [disabled]="abriendo()" (click)="ir('https')">
          <ion-icon name="navigate-outline" aria-hidden="true" />Cómo llegar
        </button>
      }
      @if (fallo()) {
        <ui-banner tono="alerta">No se pudo abrir la app de mapas. Puedes buscar estas coordenadas en tu app de mapas.</ui-banner>
      }
      <p class="ui-texto ui-suave coordenadas">{{ rotulo() }}: <span>{{ coordenadas() }}</span></p>
      <div class="enlaces">
        @if (discreto()) { <button uiBoton variante="texto" type="button" [disabled]="abriendo()" (click)="ir('https')">Cómo llegar</button> }
        @if (nativo) { <button uiBoton variante="texto" type="button" [disabled]="abriendo()" (click)="ir('geo')">Abrir en otra app de mapas</button> }
        <ng-content />
      </div>
    }
  `,
})
export class ComoLlegarBloque {
  private readonly como = inject(ComoLlegar);

  readonly destino = input<Posicion | null | undefined>();
  /** La ubicación no vino del GPS: se avisa antes de abrir, pero se deja continuar. */
  readonly aproximada = input(false);
  /** Decimales de las coordenadas en texto. */
  readonly decimales = input(5);
  readonly rotulo = input('Coordenadas');
  readonly discreto = input(false, { transform: booleanAttribute });
  readonly variante = input<VarianteBoton>('secundario');

  readonly valido = computed(() => posicionValida(this.destino()));
  readonly coordenadas = computed(() => {
    const d = this.destino();
    return posicionValida(d) ? textoCoordenadas(d, this.decimales()) : '';
  });
  readonly abriendo = signal(false);
  readonly fallo = signal(false);
  readonly nativo = this.como.nativo;

  constructor() {
    addIcons({ navigateOutline });
  }

  async ir(esquema: 'https' | 'geo'): Promise<void> {
    const destino = this.destino();
    if (!posicionValida(destino) || this.abriendo()) return;
    this.abriendo.set(true);
    this.fallo.set(false);
    try {
      this.fallo.set((await this.como.abrir(destino, { aproximada: this.aproximada(), esquema })) === 'fallo');
    } finally {
      this.abriendo.set(false);
    }
  }
}
