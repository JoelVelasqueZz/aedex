import { Injectable, computed, inject, signal } from '@angular/core';
import { Preferencias } from './preferencias';

/** Cómo se dibuja el 3D en este navegador, y el aviso de que va lento. */
@Injectable({ providedIn: 'root' })
export class Graficos {
  private readonly preferencias = inject(Preferencias);
  readonly modo = computed(() => this.preferencias.valor().graficos);
  readonly ligero = computed(() => this.modo() === 'ligero');
  private readonly pendiente = signal(false);
  readonly avisando = this.pendiente.asReadonly();

  /** El relieve no llega ni con la calidad mínima. Se pregunta una sola vez y nunca se cambia solo. */
  avisar(): void {
    const { graficos, avisoGraficos } = this.preferencias.valor();
    if (graficos !== 'auto' || avisoGraficos) return;
    this.preferencias.cambiar({ avisoGraficos: true });
    this.pendiente.set(true);
  }

  responder(ligero: boolean): void {
    this.pendiente.set(false);
    if (ligero) this.preferencias.cambiar({ graficos: 'ligero' });
  }

  /** El enlace de la entrada. */
  alternar(): void {
    this.pendiente.set(false);
    this.preferencias.cambiar({ graficos: this.ligero() ? 'auto' : 'ligero' });
  }
}
