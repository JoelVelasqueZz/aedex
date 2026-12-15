import { Component, input, output } from '@angular/core';
import { Icono } from './icono';

@Component({
  selector: 'app-estado-error',
  imports: [Icono],
  template: `
    <div role="alert">
      <span>{{ mensaje() }}</span>
      <button type="button" (click)="reintentar.emit()"><app-icono nombre="reintentar" /> Reintentar</button>
    </div>
  `,
  styles: `
    div { display: flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-2) var(--espacio-4); padding: var(--espacio-4); border-radius: var(--radio-s); background: var(--peligro-fondo); color: var(--peligro-texto); }
    button { display: inline-flex; align-items: center; gap: var(--espacio-2); }
  `,
})
export class EstadoError {
  readonly mensaje = input('No se pudo cargar.');
  readonly reintentar = output<void>();
}
