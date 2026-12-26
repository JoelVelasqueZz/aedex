import { Component, inject, signal } from '@angular/core';
import { Config } from '../../core/config';
import { DISPOSITIVO, instalacionPara } from '../../core/dispositivo';
import { PanelLateral } from '../../ui/panel-lateral';
import { ComoInstalar } from './como-instalar';

/** «Instalar la app»: descarga en Android, abre la app en iPhone y muestra un QR en la computadora. */
@Component({
  selector: 'app-boton-instalar',
  imports: [ComoInstalar, PanelLateral],
  template: `
    @if (que; as q) {
      @if (q.tipo === 'qr') {
        <button type="button" aria-haspopup="dialog" (click)="abierto.set(true)">Instalar la app</button>
      } @else {
        <!-- Un enlace de verdad: el navegador descarga o abre sin que nadie lo bloquee -->
        <a class="boton" [href]="q.url" [attr.download]="q.tipo === 'apk' ? '' : null" (click)="abierto.set(q.tipo === 'apk')">Instalar la app</a>
      }
      @if (abierto()) {
        <app-panel-lateral [titulo]="q.tipo === 'qr' ? 'Instala AEDEX en tu celular' : 'Descargando AEDEX'" (cerrar)="abierto.set(false)">
          <app-como-instalar [que]="q" />
        </app-panel-lateral>
      }
    }
  `,
  styles: `
    :host { display: contents; }
    button, a { flex: none; white-space: nowrap; }
  `,
})
export class BotonInstalar {
  protected readonly que = instalacionPara(inject(DISPOSITIVO), inject(Config).valor);
  protected readonly abierto = signal(false);
}
