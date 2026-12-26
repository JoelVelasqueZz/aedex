import { Injectable, computed, inject, signal } from '@angular/core';
import { Config } from './config';

/** Quita el « (simulado)» que traen los nombres de zonas y barrios. Solo para mostrar: la pantalla ya lo dice una vez. */
export const quitarSufijoSimulado = (nombre: string) => nombre.replace(' (simulado)', '');
/** Quita el «SIM-» de los códigos de demostración. Solo para mostrar y buscar: el código guardado y el QR no cambian. */
export const quitarPrefijoSimulado = (codigo: string) => codigo.replace(/^SIM-/i, '');

/**
 * Único punto que decide si se ve la etiqueta «SIMULADO» (MOSTRAR_ETIQUETA_SIMULADO, que
 * publica el gateway). Es solo presentación: no toca datos ni exportaciones. Ante cualquier
 * duda la etiqueta se muestra.
 */
@Injectable({ providedIn: 'root' })
export class Simulado {
  private readonly config = inject(Config);
  private readonly mostrar = signal(true);
  readonly visible = this.mostrar.asReadonly();
  /** Lo que se añade a la fuente de una cifra simulada. */
  readonly sufijoFuente = computed(() => (this.mostrar() ? ' · SIMULADO' : ''));

  async cargar(): Promise<void> {
    try {
      const r = await fetch(this.config.api('/api/config'), { signal: AbortSignal.timeout(3000) });
      if (r.ok) this.usar((await r.json()).mostrarEtiquetaSimulado !== false);
    } catch {
      // gateway caído o respuesta rara: la etiqueta se queda
    }
  }

  usar(mostrar: boolean): void {
    this.mostrar.set(mostrar);
  }

  nombre(texto: string): string {
    return this.mostrar() ? texto : quitarSufijoSimulado(texto);
  }

  /** El código como se lee en pantalla. Igual que en la app (movil/src/app/core/simulado.ts). */
  codigo(codigo: string): string {
    return this.mostrar() ? codigo : quitarPrefijoSimulado(codigo);
  }
}
