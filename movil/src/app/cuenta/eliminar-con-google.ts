import { Component, afterNextRender, inject, output, signal, viewChild } from '@angular/core';
import { BotonGoogle } from '../componentes/boton-google';
import { RedireccionGoogle } from '../core/google-redireccion';
import { UiBoton } from '../ui';

/** Confirmar el borrado de una cuenta sin contraseña: se vuelve a elegir la cuenta de Google. */
@Component({
  selector: 'app-eliminar-con-google',
  imports: [BotonGoogle, UiBoton],
  styles: `
    .vt-hoja__cuerpo { display: grid; gap: var(--espacio-4); padding-block: var(--espacio-2) var(--espacio-4); }
    .vt-hoja__pie { display: grid; justify-items: center; }
    p { margin: 0; }
  `,
  template: `
    <div class="vt-hoja__caja">
      <h2>Eliminar mi cuenta</h2>
      <div class="vt-hoja__cuerpo">
        <p class="ui-texto">Se borrarán tu cuenta y todos tus reportes, con sus fotos. No se puede deshacer.</p>
        @if (enAppInstalada) {
          <p class="ui-texto">Entras con Google, y en la app añadida a la pantalla de inicio no se puede confirmar. Abre AEDEX en Safari y elimínala desde allí.</p>
        } @else {
          <p class="ui-texto">Entras con Google, así que no tienes contraseña de AEDEX. Para confirmar, elige la misma cuenta de Google: <strong>al elegirla se borra todo</strong>.</p>
          <app-boton-google [separador]="false" (elegida)="elegida.emit($event)" (fallo)="error.set($event)" />
        }
        @if (error()) { <p class="ui-campo__error" role="alert">{{ error() }}</p> }
      </div>
      <div class="vt-hoja__pie">
        <button uiBoton variante="texto" type="button" (click)="cancelar.emit()">Cancelar</button>
      </div>
    </div>
  `,
})
export class EliminarConGoogle {
  private readonly google = viewChild(BotonGoogle);
  protected readonly enAppInstalada = inject(RedireccionGoogle).aplica;
  readonly elegida = output<string>();
  readonly cancelar = output<void>();
  readonly error = signal('');

  constructor() {
    afterNextRender(() => void this.google()?.preparar());
  }
}
