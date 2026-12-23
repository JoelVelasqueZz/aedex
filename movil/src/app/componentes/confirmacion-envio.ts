import { Component, computed, effect, inject, signal } from '@angular/core';
import { DURACION_LISTO, estadoSync } from '../cola/estado-sync';
import { Sincronizador } from '../cola/sincronizador';
import { Red } from '../core/red';
import { ROL_CIUDADANO, Sesion } from '../core/sesion';
import { Aviso } from './aviso';
import { TurnoAvisos, esFormulario } from './turno-avisos';

/**
 * «Todo enviado a las …» durante unos segundos. Va una sola vez, en AppComponent; dentro de un
 * formulario espera, para no mover lo que se está escribiendo.
 */
@Component({
  selector: 'app-confirmacion-envio',
  imports: [Aviso],
  template: `
    @if (!enFormulario() && estado(); as e) {
      <app-aviso tipo="ok" [texto]="e.texto" global />
    }
  `,
})
export class ConfirmacionEnvio {
  private readonly cola = inject(Sincronizador);
  private readonly red = inject(Red);
  private readonly sesion = inject(Sesion);
  private readonly turno = inject(TurnoAvisos);
  private readonly ahora = signal(Date.now());
  protected readonly enFormulario = computed(() => esFormulario(this.turno.ruta()));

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
