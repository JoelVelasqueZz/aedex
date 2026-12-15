import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';

export const APARIENCIAS = ['sistema', 'claro', 'oscuro'] as const;
export type Apariencia = (typeof APARIENCIAS)[number];
const CLAVE = 'vt-panel-tema';

/** public/tema-inicial.js repite esta regla. */
export const esOscuro = (a: Apariencia, sistemaOscuro: boolean) => a === 'oscuro' || (a === 'sistema' && sistemaOscuro);

@Injectable({ providedIn: 'root' })
export class Tema {
  private readonly documento = inject(DOCUMENT);
  private readonly sistema = signal(false);
  private readonly elegida = signal<Apariencia>(
    APARIENCIAS.find((a) => a === localStorage.getItem(CLAVE)) ?? 'sistema',
  );
  readonly apariencia = this.elegida.asReadonly();
  readonly oscuro = computed(() => esOscuro(this.elegida(), this.sistema()));

  constructor() {
    const consulta = this.documento.defaultView?.matchMedia?.('(prefers-color-scheme: dark)');
    this.sistema.set(!!consulta?.matches);
    consulta?.addEventListener?.('change', (e) => this.sistema.set(e.matches));
    effect(() => this.documento.documentElement.classList.toggle('oscuro', esOscuro(this.elegida(), this.sistema())));
  }

  elegir(a: Apariencia): void {
    this.elegida.set(a);
    localStorage.setItem(CLAVE, a);
  }
}
