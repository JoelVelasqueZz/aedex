import { Component, input, output, signal } from '@angular/core';
import { descargar } from '../../core/csv';

/** Los códigos de recuperación, la única vez que se ven. No se sigue hasta confirmar que están guardados. */
@Component({
  selector: 'app-codigos-recuperacion',
  template: `
    <p>Cada uno sirve una vez, si pierdes el teléfono. <strong>No se volverán a mostrar.</strong></p>
    <ul class="codigos">
      @for (c of codigos(); track c) {
        <li>{{ c }}</li>
      }
    </ul>
    <div class="botones">
      <button type="button" (click)="copiar()">Copiar</button>
      <button type="button" (click)="guardar()">Descargar</button>
    </div>
    <p class="suave estado" role="status">{{ aviso() }}</p>
    <label class="guardados" for="guardados"><input #guardados type="checkbox" id="guardados" (change)="marcado.set(guardados.checked)" />Ya los guardé</label>
    <button type="button" class="principal" [disabled]="!marcado()" (click)="continuar.emit()">Continuar</button>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-3); }
    p { margin: 0; }
    .codigos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--espacio-2); margin: 0; padding: var(--espacio-3); border-radius: var(--radio-s); background: var(--hundido); color: var(--titulo); font-weight: 600; letter-spacing: 0.04em; list-style: none; text-align: center; user-select: all; }
    .botones { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--espacio-3); }
    .estado:empty { display: none; }
    .guardados { display: flex; align-items: center; gap: var(--espacio-3); min-height: var(--control); cursor: pointer; }
    .guardados input { width: 20px; height: 20px; margin: 0; }
    button:disabled { cursor: not-allowed; }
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
      this.aviso.set('No se pudieron copiar. Descárgalos o selecciónalos.');
    }
  }

  protected guardar(): void {
    const texto = ['Códigos de recuperación de AEDEX. Cada uno sirve una vez.', '', ...this.codigos(), ''].join('\r\n');
    descargar('aedex-codigos-recuperacion.txt', texto, 'text/plain;charset=utf-8');
    this.aviso.set('Archivo descargado. Guárdalo en un sitio seguro.');
  }
}
