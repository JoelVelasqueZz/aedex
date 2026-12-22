import { Component, input, output } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { backspaceOutline } from 'ionicons/icons';
import { vibrarToque } from './tacto';

export type Tecla = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'borrar' | 'limpiar';

export const MAXIMO_HUEVOS = 100_000;

/**
 * Aplica una tecla al conteo. Sin valor sigue sin valor si se borra; un dígito de más que pasa del
 * máximo que admite el servidor simplemente no entra.
 */
export function teclear(valor: number | null, tecla: Tecla): number | null {
  if (tecla === 'limpiar') return null;
  if (tecla === 'borrar') {
    if (valor === null) return null;
    const resto = String(valor).slice(0, -1);
    return resto === '' ? null : Number(resto);
  }
  const siguiente = Number(`${valor ?? ''}${tecla}`);
  return siguiente > MAXIMO_HUEVOS ? valor : siguiente;
}

const FILAS: { tecla: Tecla; texto: string; etiqueta: string }[] = [
  ...(['7', '8', '9', '4', '5', '6', '1', '2', '3'] as const).map((t) => ({ tecla: t, texto: t, etiqueta: t })),
  { tecla: 'limpiar', texto: 'C', etiqueta: 'Borrar todo' },
  { tecla: '0', texto: '0', etiqueta: '0' },
  { tecla: 'borrar', texto: '', etiqueta: 'Borrar el último dígito' },
];

/** Teclado numérico grande para contar huevos con una sola mano, incluso con guantes. */
@Component({
  selector: 'ui-teclado',
  imports: [IonIcon],
  template: `
    <div class="ui-teclado" role="group" aria-label="Teclado numérico">
      @for (k of teclas; track k.tecla) {
        <button type="button" class="ui-teclado__tecla" [attr.aria-label]="k.etiqueta" (click)="pulsar(k.tecla)">
          @if (k.tecla === 'borrar') {
            <ion-icon name="backspace-outline" aria-hidden="true" />
          } @else {
            {{ k.texto }}
          }
        </button>
      }
    </div>
  `,
})
export class UiTeclado {
  /** El teclado no guarda nada: avisa de cada tecla y quien lo usa decide. */
  readonly tecla = output<Tecla>();
  readonly deshabilitado = input(false);
  protected readonly teclas = FILAS;

  constructor() {
    addIcons({ backspaceOutline });
  }

  protected pulsar(t: Tecla): void {
    if (this.deshabilitado()) return;
    void vibrarToque();
    this.tecla.emit(t);
  }
}
