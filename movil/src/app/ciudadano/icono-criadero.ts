import { Component, input } from '@angular/core';
import { TipoCriadero } from './reporte';

/** Dibujo de línea de cada criadero, para reconocerlo sin leer. Toma el color del texto. */
@Component({
  selector: 'app-icono-criadero',
  styles: `
    :host { display: block; flex: none; width: 44px; height: 44px; }
    svg { display: block; width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  `,
  template: `
    <svg viewBox="0 0 48 48" aria-hidden="true">
      @switch (tipo()) {
        @case ('LLANTA') {
          <circle cx="24" cy="24" r="19" /><circle cx="24" cy="24" r="10" /><circle cx="24" cy="24" r="2.5" />
          <path d="M24 5v4.5M37.4 10.6l-3.2 3.2M43 24h-4.5M37.4 37.4l-3.2-3.2M24 43v-4.5M10.6 37.4l3.2-3.2M5 24h4.5M10.6 10.6l3.2 3.2" />
        }
        @case ('TANQUE') {
          <ellipse cx="24" cy="10" rx="14" ry="4.5" />
          <path d="M10 10v28c0 2.5 6.3 4.5 14 4.5S38 40.5 38 38V10M10 19.5c0 2.5 6.3 4.5 14 4.5s14-2 14-4.5M10 29c0 2.5 6.3 4.5 14 4.5S38 31.5 38 29" />
        }
        @case ('RECIPIENTE') {
          <ellipse cx="24" cy="18" rx="15" ry="4.5" />
          <path d="M9 18l3.7 21c.4 2 5.3 3.5 11.3 3.5S34.9 41 35.3 39L39 18M9 18C9 1.5 39 1.5 39 18" />
        }
        @case ('MACETA_O_FLORERO') {
          <path d="M12 26h24v5H12zM14.5 31L17 43h14l2.5-12M24 26V13M24 20c-7 0-11-3.5-11-9.5 7 0 11 3.5 11 9.5zM24 15c0-6 3.5-10 10-10 0 6.5-3.5 10-10 10z" />
        }
        @case ('BOTELLA_O_LATA') {
          <path d="M14 5h6v8c0 3.5 4 4.5 4 9.5V40a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3V22.5c0-5 4-6 4-9.5zM10 27h14M10 35h14" />
          <ellipse cx="35" cy="22" rx="6" ry="2" />
          <path d="M29 22v19c0 1.2 2.7 2 6 2s6-.8 6-2V22" />
        }
        @case ('CANALETA') {
          <path d="M7 19L15 6h30v13M20 19l5-13M33 19l2-13M3 19h42v3a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM32 27v7h7v-7M35.5 38.5c1.7 2.2 2.5 3.3 2.5 4.5a2.5 2.5 0 0 1-5 0c0-1.2.8-2.3 2.5-4.5z" />
        }
        @default {
          <path d="M24 4c6 7.5 9 12 9 17a9 9 0 0 1-18 0c0-5 3-9.5 9-17zM7 33c3 4.5 9.5 7 17 7s14-2.5 17-7M15 32.5c2 1.7 5.2 2.5 9 2.5s7-.8 9-2.5" />
        }
      }
    </svg>
  `,
})
export class IconoCriadero {
  readonly tipo = input.required<TipoCriadero>();
}
