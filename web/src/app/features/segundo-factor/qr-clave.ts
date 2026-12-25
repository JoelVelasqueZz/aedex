import { Component, computed, input, signal } from '@angular/core';
import { encode } from 'uqr';

/** QR y clave para la app autenticadora. El QR se dibuja aquí: la clave no sale a ningún otro servicio. */
@Component({
  selector: 'app-qr-clave',
  template: `
    <p>Escanea el código con Google Authenticator o Microsoft Authenticator.</p>
    <svg class="qr" [attr.viewBox]="'0 0 ' + qr().lado + ' ' + qr().lado" role="img" aria-label="Código QR para la app autenticadora" shape-rendering="crispEdges">
      <path [attr.d]="qr().trazo" />
    </svg>
    <p class="suave">Si la app está en este mismo equipo, escribe o pega esta clave:</p>
    <p class="clave">{{ grupos() }}</p>
    <button type="button" (click)="copiar()">Copiar la clave</button>
    <p class="suave estado" role="status">{{ aviso() }}</p>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-3); }
    p { margin: 0; }
    /* Siempre oscuro sobre claro, también en el tema oscuro: si no, hay cámaras que no lo leen */
    .qr { align-self: center; width: min(208px, 100%); height: auto; aspect-ratio: 1; border-radius: var(--radio-s); background: var(--qr-papel); }
    .qr path { fill: var(--qr-tinta); }
    .clave { padding: var(--espacio-3); border-radius: var(--radio-s); background: var(--hundido); color: var(--titulo); font-weight: 600; letter-spacing: 0.08em; text-align: center; overflow-wrap: anywhere; user-select: all; }
    .estado:empty { display: none; }
  `,
})
export class QrClave {
  readonly secreto = input.required<string>();
  readonly uri = input.required<string>();
  protected readonly aviso = signal('');
  protected readonly grupos = computed(() => this.secreto().replace(/(.{4})(?=.)/g, '$1 '));
  protected readonly qr = computed(() => {
    // Borde de 4 módulos: el margen claro que piden los lectores
    const { size, data } = encode(this.uri(), { border: 4 });
    const trazo = data.flatMap((fila, y) => fila.map((oscuro, x) => (oscuro ? `M${x} ${y}h1v1h-1z` : ''))).join('');
    return { lado: size, trazo };
  });

  protected async copiar(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.secreto());
      this.aviso.set('Clave copiada.');
    } catch {
      this.aviso.set('No se pudo copiar. Selecciona la clave y cópiala.');
    }
  }
}
