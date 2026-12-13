import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DURACION_LISTO, estadoSync } from '../cola/estado-sync';
import { Sincronizador } from '../cola/sincronizador';
import { Red } from '../core/red';
import { Aviso } from './aviso';

/** Estado de sincronización. Solo ocupa sitio cuando hay algo que decir. */
@Component({
  selector: 'app-franja-sync',
  imports: [Aviso],
  template: `
    @if (estado(); as e) {
      <app-aviso [tipo]="e.tipo" [icono]="e.icono" [texto]="e.texto" [accion]="e.accion" (actuar)="actuar(e.accion)" />
    }
  `,
})
export class FranjaSync {
  private readonly cola = inject(Sincronizador);
  private readonly red = inject(Red);
  private readonly router = inject(Router);
  private readonly ahora = signal(Date.now());

  readonly estado = computed(() =>
    estadoSync({
      conectado: this.red.conectado(),
      enviando: this.cola.enviando(),
      pendientes: this.cola.pendientes(),
      rechazadas: this.cola.rechazadas(),
      fallo: this.cola.fallo(),
      ultimoEnvio: this.cola.ultimoEnvio(),
      ahora: this.ahora(),
    }),
  );

  constructor() {
    // Vuelve a mirar el reloj cuando la confirmación de envío debe desaparecer
    effect((alLimpiar) => {
      const ultimo = this.cola.ultimoEnvio();
      if (ultimo === null) return;
      this.ahora.set(Date.now());
      const t = setTimeout(() => this.ahora.set(Date.now()), Math.max(0, ultimo + DURACION_LISTO - Date.now()) + 50);
      alLimpiar(() => clearTimeout(t));
    });
  }

  actuar(accion: string): void {
    if (accion === 'Revisar') void this.router.navigateByUrl('/pendientes');
    else void this.cola.sincronizar();
  }
}
