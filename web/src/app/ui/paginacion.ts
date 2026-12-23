import { Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-paginacion',
  template: `
    <nav aria-label="Paginación">
      <p class="suave" role="status">{{ tramo() }}</p>
      <button type="button" [hidden]="paginas() === 1" [disabled]="pagina() <= 1" (click)="cambiar.emit(pagina() - 1)">Anterior</button>
      <button type="button" [hidden]="paginas() === 1" [disabled]="pagina() >= paginas()" (click)="cambiar.emit(pagina() + 1)">Siguiente</button>
    </nav>
  `,
  styles: `
    nav { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: var(--espacio-2); }
    p { margin: 0 auto 0 0; }
    button { border-color: transparent; background: none; color: var(--acento-texto); }
    button[hidden] { display: none; }
    button:hover:not(:disabled) { border-color: transparent; background: var(--acento-fondo); }
    button:disabled { cursor: default; opacity: 0.5; }
  `,
})
export class Paginacion {
  readonly pagina = input.required<number>();
  readonly tamano = input.required<number>();
  readonly total = input.required<number>();
  readonly cambiar = output<number>();
  protected readonly paginas = computed(() => Math.max(1, Math.ceil(this.total() / this.tamano())));
  protected readonly tramo = computed(() => {
    const desde = (this.pagina() - 1) * this.tamano() + 1;
    return this.total() ? `${desde}–${Math.min(desde + this.tamano() - 1, this.total())} de ${this.total()}` : '0 de 0';
  });
}
