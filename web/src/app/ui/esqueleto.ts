import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-esqueleto',
  template: `
    <div role="status">
      <span class="solo-lectores">Cargando…</span>
      @for (i of filas(); track i) {
        <span class="linea" aria-hidden="true"></span>
      }
    </div>
  `,
  styles: `
    div { display: flex; flex-direction: column; gap: var(--espacio-2); }
    .linea { height: 16px; border-radius: var(--radio-s); background: var(--hundido); animation: latido 900ms ease-in-out infinite alternate; }
    .linea:last-child { width: 60%; }
    @keyframes latido { to { opacity: 0.45; } }
  `,
})
export class Esqueleto {
  readonly lineas = input(3);
  protected readonly filas = computed(() => Array.from({ length: this.lineas() }, (_, i) => i));
}
