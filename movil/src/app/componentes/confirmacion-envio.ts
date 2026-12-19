import { Component, computed, effect, inject, signal } from '@angular/core';
import { DURACION_LISTO, estadoSync } from '../cola/estado-sync';
import { Sincronizador } from '../cola/sincronizador';
import { Red } from '../core/red';
import { ROL_CIUDADANO, Sesion } from '../core/sesion';
import { Aviso } from './aviso';

/**
 * «Todo enviado a las …» durante unos segundos, arriba y sobre la barra de título:
 * así no tapa la lista ni la empuja. Va una sola vez, en AppComponent.
 */
@Component({
  selector: 'app-confirmacion-envio',
  imports: [Aviso],
  styles: `
    :host { position: absolute; inset: calc(var(--ion-safe-area-top, 0px) + 1px) var(--espacio-4) auto;
      z-index: 30000; pointer-events: none; }
    app-aviso { display: block; animation: bajar 0.2s ease-out; }
    @keyframes bajar { from { opacity: 0; transform: translateY(-8px); } }
  `,
  template: `
    @if (estado(); as e) {
      <app-aviso [tipo]="e.tipo" [icono]="e.icono" [texto]="e.texto" />
    }
  `,
})
export class ConfirmacionEnvio {
  private readonly cola = inject(Sincronizador);
  private readonly red = inject(Red);
  private readonly sesion = inject(Sesion);
  private readonly ahora = signal(Date.now());

  readonly estado = computed(() => {
    const e = estadoSync({
      conectado: this.red.conectado(),
      esperaWifi: this.red.enEsperaDeWifi(),
      enviando: this.cola.enviando(),
      pendientes: this.cola.pendientes(),
      rechazadas: this.cola.rechazadas(),
      fallo: this.cola.fallo(),
      ciudadano: this.sesion.usuario()?.rol === ROL_CIUDADANO,
      ultimoEnvio: this.cola.ultimoEnvio(),
      ahora: this.ahora(),
    });
    return e?.tipo === 'ok' ? e : null;
  });

  constructor() {
    // Vuelve a mirar el reloj cuando la confirmación debe desaparecer
    effect((alLimpiar) => {
      const ultimo = this.cola.ultimoEnvio();
      if (ultimo === null) return;
      this.ahora.set(Date.now());
      const t = setTimeout(() => this.ahora.set(Date.now()), Math.max(0, ultimo + DURACION_LISTO - Date.now()) + 50);
      alLimpiar(() => clearTimeout(t));
    });
  }
}
