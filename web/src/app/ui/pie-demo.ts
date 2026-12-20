import { Component } from '@angular/core';

/** Siempre visible: no depende del interruptor de la etiqueta «SIMULADO». */
@Component({
  selector: 'app-pie-demo',
  template: 'Demo académica · reportes e inspecciones simulados',
  styles: `:host { display: block; padding: var(--espacio-2) var(--espacio-4); text-align: center; color: var(--suave); font-size: var(--letra-etiqueta); }`,
})
export class PieDemo {}
