import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { estadoSync } from '../cola/estado-sync';
import { Sincronizador } from '../cola/sincronizador';
import { Red } from '../core/red';
import { Aviso } from './aviso';

/**
 * Estado de sincronización. Solo ocupa sitio cuando hay algo que decir.
 * La confirmación «Todo enviado» no va aquí: la muestra ConfirmacionEnvio arriba,
 * sobre la barra, para no tapar la lista.
 */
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

  readonly estado = computed(() => {
    const e = estadoSync({
      conectado: this.red.conectado(),
      esperaWifi: this.red.enEsperaDeWifi(),
      enviando: this.cola.enviando(),
      pendientes: this.cola.pendientes(),
      rechazadas: this.cola.rechazadas(),
      fallo: this.cola.fallo(),
      // Sin último envío nunca sale la confirmación
      ultimoEnvio: null,
      ahora: 0,
    });
    return e?.tipo === 'ok' ? null : e;
  });

  actuar(accion: string): void {
    if (accion === 'Revisar') void this.router.navigateByUrl('/pendientes');
    else void this.cola.sincronizar({ forzar: true });
  }
}
