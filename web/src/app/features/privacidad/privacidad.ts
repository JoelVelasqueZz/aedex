import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';
import { CIERRE, CONTACTO, INTRODUCCION, SECCIONES, VIGENCIA } from './privacidad.textos';

/** Aviso de privacidad público. El texto está en privacidad.textos.ts, que comparte con la app. */
@Component({
  selector: 'app-privacidad',
  imports: [Logo, PieDemo, RouterLink],
  template: `
    <a class="marca" routerLink="/login" aria-label="AEDEX, ir a la entrada"><app-logo />AEDEX</a>
    <main>
      <h1>Privacidad en AEDEX</h1>
      <p class="suave">Vigente desde el {{ vigencia }}</p>
      <p>{{ introduccion }}</p>

      @for (s of secciones; track s.titulo) {
        <h2>{{ s.titulo }}</h2>
        @for (d of s.datos; track d.que) {
          <div class="dato">
            <h3>{{ d.que }}</h3>
            <p>{{ d.para }}</p>
            <p><strong>Cuánto tiempo:</strong> {{ d.cuanto }}</p>
          </div>
        }
        @if (s.lista) {
          <ul>
            @for (l of s.lista; track l) { <li>{{ l }}</li> }
          </ul>
        }
        @for (p of s.parrafos; track p) { <p>{{ p }}</p> }
        @if (s.enlace; as e) { <p><a [href]="e.url" target="_blank" rel="noopener">{{ e.texto }}</a></p> }
      }
      <p><a routerLink="/eliminar-cuenta">Cómo eliminar tu cuenta, paso a paso</a></p>

      <h2>Contacto</h2>
      <p>Para cualquier duda o pedido sobre tus datos, escribe a <a href="mailto:{{ contacto }}">{{ contacto }}</a>.</p>
      <p class="suave">{{ cierre }}</p>
    </main>
    <app-pie-demo />
  `,
  styles: `
    .dato { margin: 0 0 var(--espacio-4); padding-inline-start: var(--espacio-4); border-inline-start: 2px solid var(--borde); }
    .dato p { margin: 0; }
    h3 { margin: 0 0 var(--espacio-1); font-size: inherit; line-height: 1.4; }
    a { overflow-wrap: anywhere; }
  `,
  host: { class: 'lectura-publica' },
})
export class Privacidad {
  protected readonly vigencia = VIGENCIA;
  protected readonly contacto = CONTACTO;
  protected readonly introduccion = INTRODUCCION;
  protected readonly secciones = SECCIONES;
  protected readonly cierre = CIERRE;
}
