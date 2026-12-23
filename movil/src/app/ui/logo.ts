import { Component } from '@angular/core';

/** La marca, con los mismos trazos que en el panel (web/src/app/ui/logo.ts): una loma que es una A y el agua. */
@Component({
  selector: 'ui-logo',
  template: `
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M3.6 27.2C8 21.4 9.4 5 15.7 5c6.4 0 6.9 14.6 12.7 22.2" />
      <path class="fina" d="M19.6 4.3c4.5 2.5 5 10.6 9 16.4" />
      <path class="agua" d="M10.6 20.9c1.9-1.7 3.6-1.7 5.4 0s3.6 1.7 5.6 0" />
    </svg>
  `,
  styles: `
    :host { display: inline-flex; flex: none; width: 32px; height: 32px; color: inherit; }
    svg { width: 100%; height: 100%; overflow: visible; }
    path { fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; }
    .fina { stroke-width: 1.5; opacity: 0.6; }
    .agua { stroke: var(--marca-oro); stroke-width: 2.8; }
  `,
})
export class UiLogo {}
