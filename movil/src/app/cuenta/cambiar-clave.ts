import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, output, signal } from '@angular/core';
import { IonSpinner } from '@ionic/angular';
import { ApiCuenta, errorCuenta } from '../core/cuenta';
import { UiBoton, UiCampo } from '../ui';

interface Errores {
  actual?: string;
  nueva?: string;
  /** Lo que no es de un campo: sin señal o el servidor. */
  envio?: string;
}

/** Cambiar la contraseña, con los mismos campos que la entrada y cada error junto al suyo. */
@Component({
  selector: 'app-cambiar-clave',
  imports: [IonSpinner, UiBoton, UiCampo],
  styles: `
    .vt-hoja__cuerpo { display: grid; gap: var(--espacio-4); padding-block: var(--espacio-2) var(--espacio-4); }
    .vt-hoja__pie { display: grid; gap: var(--espacio-2); justify-items: center; }
    .vt-hoja__pie > :first-child { width: 100%; }
    .vt-hoja__pie > :last-child { justify-self: center; }
    p { margin: 0; }
  `,
  template: `
    <form class="vt-hoja__caja" novalidate (submit)="$event.preventDefault(); guardar()">
      <h2>Cambiar contraseña</h2>
      <div class="vt-hoja__cuerpo">
        <ui-campo etiqueta="Contraseña actual" tipo="password" autocompletar="current-password" [error]="errores().actual ?? ''" [(valor)]="actual" />
        <ui-campo etiqueta="Contraseña nueva" tipo="password" autocompletar="new-password" ayuda="Entre 8 y 72 caracteres." [error]="errores().nueva ?? ''" [(valor)]="nueva" />
        @if (errores().envio; as e) { <p class="ui-campo__error" role="alert">{{ e }}</p> }
      </div>
      <div class="vt-hoja__pie">
        <button uiBoton principal type="submit" [disabled]="guardando()">
          @if (guardando()) { <ion-spinner name="dots" aria-label="Guardando" /> } @else { Cambiar contraseña }
        </button>
        <button uiBoton variante="texto" type="button" (click)="cancelar.emit()">Cancelar</button>
      </div>
    </form>
  `,
})
export class CambiarClave {
  private readonly api = inject(ApiCuenta);
  readonly cambiada = output<void>();
  readonly cancelar = output<void>();
  readonly actual = signal('');
  readonly nueva = signal('');
  readonly errores = signal<Errores>({});
  readonly guardando = signal(false);

  async guardar(): Promise<void> {
    if (this.guardando()) return;
    const largo = this.nueva().length;
    const errores: Errores = {
      ...(!this.actual() && { actual: 'Escribe tu contraseña actual.' }),
      ...((largo < 8 || largo > 72) && { nueva: 'La contraseña nueva debe tener entre 8 y 72 caracteres.' }),
    };
    this.errores.set(errores);
    if (errores.actual || errores.nueva) return;
    this.guardando.set(true);
    try {
      await this.api.cambiarPassword(this.actual(), this.nueva());
      this.cambiada.emit();
    } catch (e) {
      const estado = e instanceof HttpErrorResponse ? e.status : 0;
      this.errores.set({ [estado === 403 ? 'actual' : estado === 400 ? 'nueva' : 'envio']: errorCuenta(e) });
    } finally {
      this.guardando.set(false);
    }
  }
}
