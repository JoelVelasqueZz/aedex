import { Component, input } from '@angular/core';
import { EncabezadoPagina } from '../ui/encabezado-pagina';
import { EstadoVacio } from '../ui/estado-vacio';

/** Pantallas que llegan en los siguientes pasos. */
@Component({
  selector: 'app-pendiente',
  imports: [EncabezadoPagina, EstadoVacio],
  template: `
    <div class="contenido">
      <app-encabezado-pagina [titulo]="titulo()" />
      <app-estado-vacio titulo="Todavía no está disponible" texto="Esta pantalla llegará en una próxima fase." />
    </div>
  `,
  styles: `.contenido { max-width: 1200px; margin: 0 auto; }`,
})
export class Pendiente {
  readonly titulo = input('');
}
