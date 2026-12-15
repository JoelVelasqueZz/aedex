import { Component } from '@angular/core';

/** Marca propia: un hexágono con un punto central. */
@Component({
  selector: 'app-logo',
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 2.5 20.2 7.25v9.5L12 21.5 3.8 16.75v-9.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
      <circle cx="12" cy="12" r="3.25" fill="currentColor" />
    </svg>
  `,
  styles: `:host { display: inline-flex; flex: none; width: 28px; height: 28px; color: var(--acento-texto); } svg { width: 100%; height: 100%; }`,
})
export class Logo {}
