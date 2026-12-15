import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Preferencias } from './preferencias';

/**
 * Tono corto para alertas nuevas. Los navegadores bloquean el audio hasta que la persona
 * interactúa con la página: antes de eso, o si no se permite, no hace nada y no falla.
 */
@Injectable({ providedIn: 'root' })
export class Sonido {
  private readonly preferencias = inject(Preferencias);
  private interactuo = false;
  private contexto?: AudioContext;

  constructor() {
    const documento = inject(DOCUMENT);
    const marcar = () => (this.interactuo = true);
    for (const evento of ['pointerdown', 'keydown']) documento.addEventListener(evento, marcar, { once: true, capture: true });
  }

  tocar(): void {
    if (!this.preferencias.valor().sonido) return;
    if (!(navigator.userActivation?.hasBeenActive || this.interactuo)) return;
    void this.tono().catch(() => {});
  }

  private async tono(): Promise<void> {
    if (typeof AudioContext === 'undefined') return;
    const c = (this.contexto ??= new AudioContext());
    if (c.state === 'suspended') await c.resume();
    const oscilador = c.createOscillator();
    const volumen = c.createGain();
    oscilador.frequency.value = 880;
    volumen.gain.value = 0.08;
    oscilador.connect(volumen);
    volumen.connect(c.destination);
    oscilador.start();
    oscilador.stop(c.currentTime + 0.18);
  }
}
