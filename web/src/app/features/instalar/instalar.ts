import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Config } from '../../core/config';
import { DISPOSITIVO, IR_A, instalacionPara } from '../../core/dispositivo';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';
import { ComoInstalar } from './como-instalar';

/**
 * Lo que abre el QR de la portada. Empieza sola la descarga o abre la app, según el celular; el botón
 * queda por si el navegador no deja empezar sin un toque.
 */
@Component({
  selector: 'app-instalar',
  imports: [ComoInstalar, Logo, PieDemo, RouterLink],
  host: { class: 'lectura-publica' },
  template: `
    <a class="marca" routerLink="/"><app-logo /> AEDEX</a>
    <main>
      <h1>{{ que?.tipo === 'apk' ? 'Descargando AEDEX' : 'Instala AEDEX en tu celular' }}</h1>
      @if (que; as q) {
        <app-como-instalar [que]="q" />
        @if (q.tipo === 'qr' && appUrl) { <p class="ya">¿Ya estás en tu celular? <a [href]="appUrl">Usa la app en el navegador</a>.</p> }
        @if (q.tipo === 'apk') {
          <p class="hacer"><a class="principal" [href]="q.url" download>Descargar otra vez</a></p>
        } @else if (q.tipo === 'web') {
          <p class="hacer"><a class="principal" [href]="q.url">Abrir la app</a></p>
        }
      } @else {
        <p>La app todavía no está disponible para este aparato.</p>
        <p class="hacer"><a class="boton" routerLink="/">Volver al inicio</a></p>
      }
    </main>
    <app-pie-demo />
  `,
  styles: `
    .hacer { margin-top: var(--espacio-5); }
    app-como-instalar { --lado-qr: start; }
    .ya { margin-top: var(--espacio-4); }
  `,
})
export class Instalar {
  protected readonly appUrl = inject(Config).valor.appUrl;
  protected readonly que = instalacionPara(inject(DISPOSITIVO), inject(Config).valor);

  constructor() {
    if (this.que && this.que.tipo !== 'qr') inject(IR_A)(this.que.url);
  }
}
