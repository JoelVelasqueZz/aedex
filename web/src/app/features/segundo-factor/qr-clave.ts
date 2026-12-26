import { Component, computed, input, signal } from '@angular/core';
import { CodigoQr } from '../../ui/codigo-qr';

/** QR y clave para la app autenticadora. El QR se dibuja aquí: la clave no sale a ningún otro servicio. */
@Component({
  selector: 'app-qr-clave',
  imports: [CodigoQr],
  template: `
    <p>Escanea el código con Google Authenticator o Microsoft Authenticator.</p>
    <app-codigo-qr [texto]="uri()" etiqueta="Código QR para la app autenticadora" />
    <p class="suave">Si la app está en este mismo equipo, escribe o pega esta clave:</p>
    <p class="clave">{{ grupos() }}</p>
    <button type="button" (click)="copiar()">Copiar la clave</button>
    <p class="suave estado" role="status">{{ aviso() }}</p>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-3); }
    p { margin: 0; }
    app-codigo-qr { align-self: center; }
    .clave { padding: var(--espacio-3); border-radius: var(--radio-s); background: var(--hundido); color: var(--titulo); font-weight: 600; letter-spacing: 0.08em; text-align: center; overflow-wrap: anywhere; user-select: all; }
    .estado:empty { display: none; }
  `,
})
export class QrClave {
  readonly secreto = input.required<string>();
  readonly uri = input.required<string>();
  protected readonly aviso = signal('');
  protected readonly grupos = computed(() => this.secreto().replace(/(.{4})(?=.)/g, '$1 '));

  protected async copiar(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.secreto());
      this.aviso.set('Clave copiada.');
    } catch {
      this.aviso.set('No se pudo copiar. Selecciona la clave y cópiala.');
    }
  }
}
