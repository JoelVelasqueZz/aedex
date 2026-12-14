import { Component, input } from '@angular/core';

/** Pantallas que llegan en los siguientes pasos. */
@Component({
  selector: 'app-pendiente',
  template: `
    <h1>{{ titulo() }}</h1>
    <p class="vacio">Esta pantalla todavía no está disponible.</p>
  `,
})
export class Pendiente {
  readonly titulo = input('');
}
