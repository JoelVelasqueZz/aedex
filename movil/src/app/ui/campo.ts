import { Component, input, model, signal } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline } from 'ionicons/icons';

let siguiente = 0;

/** Campo de texto con etiqueta visible arriba, ayuda y error con icono (el color no va solo). */
@Component({
  selector: 'ui-campo',
  imports: [IonIcon],
  template: `
    <div class="ui-campo" [class.ui-campo--error]="!!error()">
      <label class="ui-campo__etiqueta" [for]="id">{{ etiqueta() }}</label>
      <div class="ui-campo__caja">
      <input
        class="ui-campo__entrada"
        [id]="id"
        [type]="tipo() === 'password' && visible() ? 'text' : tipo()"
        [placeholder]="marcador()"
        [value]="valor()"
        [attr.autocomplete]="autocompletar() || null"
        [attr.inputmode]="modo() || null"
        [attr.aria-invalid]="!!error()"
        [attr.aria-describedby]="error() || ayuda() ? id + '-nota' : null"
        (input)="valor.set($any($event.target).value)"
      />
      @if (tipo() === 'password') {
        <button type="button" class="ui-campo__mostrar" [attr.aria-pressed]="visible()" [attr.aria-label]="(visible() ? 'Ocultar' : 'Mostrar') + ' la contraseña'" [attr.aria-controls]="id" (click)="visible.set(!visible())">{{ visible() ? 'Ocultar' : 'Mostrar' }}</button>
      }
      </div>
      @if (error()) {
        <p class="ui-campo__error" [id]="id + '-nota'"><ion-icon name="alert-circle-outline" aria-hidden="true" />{{ error() }}</p>
      } @else if (ayuda()) {
        <p class="ui-campo__ayuda" [id]="id + '-nota'">{{ ayuda() }}</p>
      }
    </div>
  `,
})
export class UiCampo {
  readonly etiqueta = input.required<string>();
  readonly tipo = input('text');
  readonly marcador = input('');
  readonly ayuda = input('');
  readonly error = input('');
  readonly autocompletar = input('');
  readonly modo = input('');
  readonly valor = model('');
  /** Solo en contraseñas: se ve lo escrito mientras la persona quiera. */
  protected readonly visible = signal(false);
  protected readonly id = `ui-campo-${++siguiente}`;

  constructor() {
    addIcons({ alertCircleOutline });
  }
}
