import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../environments/environment';

const CLAVE = 'mostrar-etiqueta-simulado';

/** La única llamada de la app que va al gateway; el resto sigue en core/api.ts. */
export function urlConfig(): string {
  return `${Capacitor.isNativePlatform() ? environment.configNativo : ''}/api/config`;
}

/**
 * Único punto que decide si se ve la etiqueta «SIMULADO» (MOSTRAR_ETIQUETA_SIMULADO, que
 * publica el gateway). Es solo presentación. Vale lo último leído; si nunca se pudo
 * leer, se muestra.
 */
@Injectable({ providedIn: 'root' })
export class Simulado {
  private readonly http = inject(HttpClient);
  private readonly mostrar = signal(true);
  readonly visible = this.mostrar.asReadonly();

  /** Solo espera a lo guardado: el arranque no depende de la red. */
  async cargar(): Promise<void> {
    this.usar((await Preferences.get({ key: CLAVE })).value !== 'false');
    void this.refrescar();
  }

  usar(mostrar: boolean): void {
    this.mostrar.set(mostrar);
  }

  private async refrescar(): Promise<void> {
    try {
      const r = await firstValueFrom(
        this.http.get<{ mostrarEtiquetaSimulado?: unknown }>(urlConfig()).pipe(timeout(8000)),
      );
      const valor = r?.mostrarEtiquetaSimulado;
      if (typeof valor !== 'boolean') return;
      this.usar(valor);
      await Preferences.set({ key: CLAVE, value: String(valor) });
    } catch {
      // sin conexión: se queda lo guardado
    }
  }
}
