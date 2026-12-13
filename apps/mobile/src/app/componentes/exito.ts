import { Component, input } from '@angular/core';

/** Confirmación a pantalla completa tras guardar: un visto que se dibuja. */
@Component({
  selector: 'app-exito',
  styles: `
    :host { position: absolute; inset: 0; z-index: 100; display: grid; place-content: center; justify-items: center;
      gap: var(--vt-e3); padding: var(--vt-e3); text-align: center;
      /* Franja verde azulado bajo la barra de estado: sus iconos son siempre claros */
      background: linear-gradient(var(--ion-color-primary) 0 var(--ion-safe-area-top, 0px), var(--ion-background-color) 0);
      animation: aparecer 0.2s ease-out; }
    svg { width: 120px; height: 120px; fill: none; stroke: var(--vt-acento-texto); stroke-linecap: round;
      stroke-linejoin: round; }
    circle, path { stroke-width: 6; stroke-dasharray: 100; animation: trazo 0.6s ease-out both; }
    path { animation-delay: 0.35s; animation-duration: 0.4s; }
    p { margin: 0; font-size: 20px; font-weight: 700; text-wrap: balance; }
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
