import { Component, input } from '@angular/core';
import type { Instalacion } from '../../core/dispositivo';
import { CodigoQr } from '../../ui/codigo-qr';

/** Los pasos que tocan en cada aparato: los usan el botón de la portada y la página que abre el QR. */
@Component({
  selector: 'app-como-instalar',
  imports: [CodigoQr],
  template: `
    @switch (que().tipo) {
      @case ('qr') {
        <p>Apunta la cámara de tu celular a este código.</p>
        <app-codigo-qr [texto]="que().url" etiqueta="Código QR para instalar la app en el celular" />
        <p class="suave">En Android se descarga la app. En iPhone y iPad se abre y te enseña cómo dejarla en la pantalla de inicio.</p>
      }
      @case ('apk') {
        <ol>
          <li>Cuando termine la descarga, toca <strong>Abrir</strong>.</li>
          <li>Si el teléfono pregunta, permite instalar apps desde tu navegador.</li>
          <li>Toca <strong>Instalar</strong> y abre AEDEX.</li>
        </ol>
        <p class="suave">Android avisará de que la app no viene de Play Store: es lo normal al instalarla desde aquí.</p>
      }
      @default {
        <p>Al abrir la app verás los pasos para dejarla en la pantalla de inicio.</p>
      }
    }
  `,
  styles: `
    :host { display: grid; gap: var(--espacio-4); }
    p, ol { margin: 0; }
    ol { display: grid; gap: var(--espacio-3); padding-inline-start: var(--espacio-5); font-size: var(--letra-subtitulo); }
    li::marker { color: var(--titulo); font-weight: 600; }
    app-codigo-qr { justify-self: var(--lado-qr, center); }
  `,
})
export class ComoInstalar {
  readonly que = input.required<Instalacion>();
}
