import { Component, input, output } from '@angular/core';
import { Icono } from './icono';

@Component({
  selector: 'app-estado-error',
  imports: [Icono],
  template: `
    <div class="aviso error" role="alert">
      <span>{{ mensaje() }}</span>
      <button type="button" (click)="reintentar.emit()"><app-icono nombre="reintentar" /> Reintentar</button>
    </div>
  `,
  styles: `
    .aviso { margin: 0; }
    button { display: inline-flex; align-items: center; gap: var(--espacio-2); }
  `,
})
export class EstadoError {
  readonly mensaje = input('No se pudo cargar.');
  readonly reintentar = output<void>();
}
