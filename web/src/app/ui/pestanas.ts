import { Component, ElementRef, inject, input, model } from '@angular/core';
import { Icono, NombreIcono } from './icono';

export interface Pestana {
  id: string;
  texto: string;
  icono?: NombreIcono;
}

/** Solo la tira de pestañas: cada panel lleva id `panel-{id}` y `aria-labelledby="pestana-{id}"`. */
@Component({
  selector: 'app-pestanas',
  imports: [Icono],
  template: `
    <div role="tablist" [attr.aria-label]="nombre()">
      @for (o of opciones(); track o.id) {
        <button
          type="button"
          role="tab"
          [id]="'pestana-' + o.id"
          [attr.aria-controls]="'panel-' + o.id"
          [attr.aria-selected]="o.id === activa()"
          [tabIndex]="o.id === activa() ? 0 : -1"
          (click)="activa.set(o.id)"
          (keydown)="mover($event, $index)"
        >
          @if (o.icono) {
            <app-icono [nombre]="o.icono" />
          }
          {{ o.texto }}
        </button>
      }
    </div>
  `,
  styles: `
    div { display: flex; gap: var(--espacio-1); padding: var(--espacio-1); border-radius: var(--radio-s); background: var(--hundido); }
    button { flex: 1; display: inline-flex; justify-content: center; align-items: center; gap: var(--espacio-2); padding: var(--espacio-2); border: 0; min-height: calc(var(--control) - var(--espacio-2)); background: transparent; color: var(--suave); font-size: var(--letra-etiqueta); }
    button[aria-selected='true'] { background: var(--superficie); box-shadow: var(--sombra); color: var(--titulo); }
  `,
})
export class Pestanas {
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly opciones = input.required<Pestana[]>();
  readonly activa = model.required<string>();
  readonly nombre = input('Secciones');

  protected mover(e: KeyboardEvent, i: number): void {
    const paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!paso) return;
    e.preventDefault();
    const n = this.opciones().length;
    const destino = (i + paso + n) % n;
    this.activa.set(this.opciones()[destino].id);
    this.raiz.nativeElement.querySelectorAll<HTMLElement>('[role=tab]')[destino]?.focus();
  }
}
