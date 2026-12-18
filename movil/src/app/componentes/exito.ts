import { Component, input } from '@angular/core';

/** Confirmación a pantalla completa tras guardar: un visto que se dibuja. */
@Component({
  selector: 'app-exito',
  styles: `
    :host { position: absolute; inset: 0; z-index: 100; display: grid; place-content: center; justify-items: center;
      gap: var(--espacio-5); padding: var(--espacio-5); text-align: center;
      background: var(--fondo);
      animation: aparecer 0.2s ease-out; }
    svg { width: 120px; height: 120px; fill: none; stroke: var(--acento-texto); stroke-linecap: round;
      stroke-linejoin: round; }
    circle, path { stroke-width: 6; stroke-dasharray: 100; animation: trazo 0.6s ease-out both; }
    path { animation-delay: 0.35s; animation-duration: 0.4s; }
    p { margin: 0; font-size: var(--letra-seccion); font-weight: 700; text-wrap: balance; }
    @keyframes trazo { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
    @keyframes aparecer { from { opacity: 0; } }
  `,
  template: `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="44" pathLength="100" />
      <path d="M30 52 L44 66 L72 37" pathLength="100" />
    </svg>
    <p role="status">{{ texto() }}</p>
  `,
})
export class Exito {
  readonly texto = input.required<string>();
}
