import { Component } from '@angular/core';

/** Siempre visible: no depende del interruptor de la etiqueta «SIMULADO». */
@Component({
  selector: 'app-pie-demo',
  template: 'Demo académica · reportes e inspecciones simulados',
  styles: `
    :host { display: block; flex: none; text-align: center; line-height: 1.4; background: var(--superficie);
      border-top: 1px solid var(--borde); color: var(--suave); font-size: var(--letra-etiqueta);
      padding: var(--espacio-1) var(--espacio-2) calc(var(--espacio-1) + var(--ion-safe-area-bottom, 0px)); }
  `,
})
export class PieDemo {}
