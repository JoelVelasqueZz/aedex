import { Component, input, output, signal } from '@angular/core';
import { borrarTemporal, entregarTexto } from '../core/archivo';
import { UiBoton } from '../ui';

const ARCHIVO = 'aedex-codigos-recuperacion.txt';

/** Los códigos de recuperación, la única vez que se ven. No se sigue hasta confirmar que están guardados. */
@Component({
  selector: 'app-codigos-recuperacion',
  imports: [UiBoton],
  template: `
    <p class="ui-texto">Cada uno sirve una vez, si pierdes el teléfono. <strong>No se volverán a mostrar.</strong> Guárdalos fuera de este teléfono.</p>
    <ul class="codigos">
      @for (c of codigos(); track c) {
        <li>{{ c }}</li>
      }
    </ul>
    <div class="botones">
      <button uiBoton variante="secundario" type="button" (click)="copiar()">Copiar</button>
      <button uiBoton variante="secundario" type="button" (click)="guardar()">Descargar</button>
    </div>
    <p class="ui-texto ui-suave estado" role="status">{{ aviso() }}</p>
    <label class="guardados" for="guardados"><input #guardados type="checkbox" id="guardados" (change)="marcado.set(guardados.checked)" />Ya los guardé</label>
    <button uiBoton principal type="button" [disabled]="!marcado()" (click)="seguir()">Continuar</button>
  `,
  styles: `
    :host { display: grid; gap: var(--espacio-3); }
    p { margin: 0; }
    .codigos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--espacio-2); margin: 0; padding: var(--espacio-3); border: 1px solid var(--borde); border-radius: var(--radio-s); color: var(--titulo); font-weight: 600; letter-spacing: 0.04em; list-style: none; text-align: center; user-select: all; }
    .botones { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--espacio-3); }
    .estado:empty { display: none; }
    .guardados { display: flex; align-items: center; gap: var(--espacio-3); min-height: 48px; font-weight: 600; }
    .guardados input { width: 24px; height: 24px; margin: 0; accent-color: var(--acento); }
  `,
})
export class CodigosRecuperacion {
  readonly codigos = input.required<string[]>();
  readonly continuar = output<void>();
  protected readonly marcado = signal(false);
  protected readonly aviso = signal('');

  protected async copiar(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.codigos().join('\n'));
      this.aviso.set('Códigos copiados.');
    } catch {
      this.aviso.set('No se pudieron copiar. Descárgalos o mantén pulsado para copiarlos.');
    }
  }

  protected async guardar(): Promise<void> {
    const texto = ['Códigos de recuperación de AEDEX. Cada uno sirve una vez.', '', ...this.codigos(), ''].join('\r\n');
    try {
      const r = await entregarTexto(ARCHIVO, texto, 'text/plain');
      this.aviso.set(r === 'descargado' ? 'Archivo descargado.' : 'Archivo compartido.');
    } catch {
      this.aviso.set('No se guardó ningún archivo.');
    }
  }

  protected seguir(): void {
    // La copia que se usó para compartir no se queda en el teléfono
    void borrarTemporal(ARCHIVO);
    this.continuar.emit();
  }
}
