import { Component, inject } from '@angular/core';
import { Demo } from '../core/demo/demo';
import { Simulado } from '../core/simulado';

/** Deja claro que lo que se ve es simulado. */
@Component({
  selector: 'app-rotulo-demo',
  styles: `p { margin: 0 0 var(--espacio-4); text-align: center; }`,
  template: `@if (demo.datos()) { <p><span class="vt-chip vt-chip--medio">{{ simulado.visible() ? 'SIMULADO · datos de demostración' : 'Datos de demostración' }}</span></p> }`,
})
export class RotuloDemo {
  readonly demo = inject(Demo);
  readonly simulado = inject(Simulado);
}
