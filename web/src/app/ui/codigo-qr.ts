import { Component, computed, input } from '@angular/core';
import { encode } from 'uqr';

/** Un QR dibujado aquí: su contenido no sale a ningún otro servicio. */
@Component({
  selector: 'app-codigo-qr',
  template: `
    <svg class="qr" [attr.viewBox]="'0 0 ' + qr().lado + ' ' + qr().lado" role="img" [attr.aria-label]="etiqueta()" shape-rendering="crispEdges">
      <path [attr.d]="qr().trazo" />
    </svg>
  `,
  styles: `
    :host { display: block; width: min(208px, 100%); }
    /* Siempre oscuro sobre claro, también en el tema oscuro: si no, hay cámaras que no lo leen */
    .qr { display: block; width: 100%; height: auto; aspect-ratio: 1; border-radius: var(--radio-s); background: var(--qr-papel); }
    .qr path { fill: var(--qr-tinta); }
  `,
})
export class CodigoQr {
  readonly texto = input.required<string>();
  readonly etiqueta = input.required<string>();
  protected readonly qr = computed(() => {
    // Borde de 4 módulos: el margen claro que piden los lectores
    const { size, data } = encode(this.texto(), { border: 4 });
    const trazo = data.flatMap((fila, y) => fila.map((oscuro, x) => (oscuro ? `M${x} ${y}h1v1h-1z` : ''))).join('');
    return { lado: size, trazo };
  });
}
