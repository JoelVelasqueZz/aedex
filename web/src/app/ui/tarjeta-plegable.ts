import { Component, input, model } from '@angular/core';
import { Icono } from './icono';

let siguiente = 0;

@Component({
  selector: 'app-tarjeta-plegable',
  imports: [Icono],
  template: `
    <h3>
      <button type="button" [attr.aria-expanded]="abierta()" [attr.aria-controls]="id" (click)="abierta.set(!abierta())">
        <span class="nombre">{{ titulo() }}</span>
        @if (activo()) {
          <span class="chip">Activo</span>
        }
        <span class="estado">{{ resumen() }}</span>
        <app-icono nombre="abajo" />
      </button>
    </h3>
    <div class="cuerpo" [id]="id" [hidden]="!abierta()"><ng-content /></div>
  `,
  styles: `
    :host { display: block; border: 1px solid var(--borde); border-radius: var(--radio-s); }
    h3 { margin: 0; font-size: var(--letra-texto); }
    button { display: flex; align-items: center; gap: var(--espacio-2); width: 100%; border: 0; background: transparent; text-align: left; }
    .nombre { flex: none; }
    .chip { padding: 0 var(--espacio-2); border-radius: var(--radio-s); background: var(--acento-fondo); color: var(--acento-texto); font-size: var(--letra-etiqueta); }
    .estado { flex: 1; min-width: 0; text-align: right; color: var(--suave); font-weight: 400; font-family: var(--fuente-texto); font-size: var(--letra-etiqueta); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    button[aria-expanded='true'] app-icono { rotate: 180deg; }
    app-icono { transition: rotate var(--transicion); }
    .cuerpo { animation: abrir 260ms cubic-bezier(0.16, 1, 0.3, 1); }
    @keyframes abrir { from { opacity: 0; translate: 0 -8px; } }
    .cuerpo { padding: 0 var(--espacio-4) var(--espacio-4); }
  `,
})
export class TarjetaPlegable {
  readonly titulo = input.required<string>();
  /** Valor actual, visible con la tarjeta cerrada. */
  readonly resumen = input('');
  readonly activo = input(false);
  readonly abierta = model(false);
  protected readonly id = `plegable-${siguiente++}`;
}
