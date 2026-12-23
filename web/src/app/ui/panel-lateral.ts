import { Component, ElementRef, OnDestroy, afterNextRender, input, output, viewChild } from '@angular/core';
import { Icono } from './icono';

let siguiente = 0;

/**
 * Detalle a la derecha (hoja inferior en pantallas estrechas). No bloquea la página.
 * Se crea para abrirlo y se destruye para cerrarlo; al destruirse devuelve el foco a donde estaba.
 */
@Component({
  selector: 'app-panel-lateral',
  imports: [Icono],
  template: `
    <div #caja class="caja" role="dialog" tabindex="-1" [attr.aria-labelledby]="id" (keydown.escape)="cerrar.emit()">
      <header>
        <h2 [id]="id">{{ titulo() }}</h2>
        <button type="button" class="cerrar" aria-label="Cerrar detalle" (click)="cerrar.emit()"><app-icono nombre="cerrar" /></button>
      </header>
      <ng-content />
    </div>
  `,
  styles: `
    .caja { position: fixed; z-index: 1050; top: var(--barra-alto); right: 0; bottom: 0; width: min(420px, 100%); overflow-y: auto; display: flex; flex-direction: column; gap: var(--espacio-4); padding: var(--espacio-5); background: var(--superficie); border-left: 1px solid var(--borde); box-shadow: var(--sombra-alta); animation: entrar 420ms cubic-bezier(0.16, 1, 0.3, 1); }
    @keyframes entrar { from { opacity: 0; translate: 48px 0; } }
    @keyframes subir { from { opacity: 0; translate: 0 64px; } }
    .caja:focus { outline: none; }
    header { display: flex; justify-content: space-between; align-items: center; gap: var(--espacio-3); }
    h2 { margin: 0; }
    .cerrar { display: inline-flex; align-items: center; justify-content: center; width: var(--control); padding: 0; flex: none; border-color: transparent; background: none; }
    @media (max-width: 800px) {
      .caja { top: auto; left: 0; width: 100%; max-height: 75dvh; border-left: 0; border-top: 1px solid var(--borde); border-radius: var(--radio-l) var(--radio-l) 0 0; animation-name: subir; }
    }
  `,
})
export class PanelLateral implements OnDestroy {
  readonly titulo = input.required<string>();
  readonly cerrar = output<void>();
  protected readonly id = `panel-lateral-${siguiente++}`;
  private readonly caja = viewChild.required<ElementRef<HTMLElement>>('caja');
  private readonly origen = document.activeElement as HTMLElement | null;

  constructor() {
    afterNextRender(() => this.caja().nativeElement.focus());
  }

  ngOnDestroy(): void {
    this.origen?.focus?.();
  }
}
