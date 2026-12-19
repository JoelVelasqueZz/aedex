import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircle, checkmarkCircle, cloudOfflineOutline, syncOutline, timeOutline, wifiOutline } from 'ionicons/icons';
import { EstadoFranja, estadoPermanente } from '../cola/estado-sync';
import { Sincronizador } from '../cola/sincronizador';
import { Red } from '../core/red';
import { ROL_CIUDADANO, Sesion } from '../core/sesion';

/** Franja fija con el estado de envío: sin señal, enviando, por enviar, falló o enviado. */
@Component({
  selector: 'app-franja-sync',
  imports: [IonButton, IonIcon],
  styles: `:host { display: block; }`,
  template: `
    @if (estado(); as e) {
      <div class="vt-franja vt-franja--{{ e.tipo }}" role="status">
        <ion-icon [name]="e.icono" aria-hidden="true" />
        <span>{{ e.texto }}</span>
        @if (e.accion) {
          <ion-button fill="clear" (click)="actuar(e.accion)">{{ e.accion }}</ion-button>
        }
      </div>
    }
  `,
})
export class FranjaSync {
  private readonly cola = inject(Sincronizador);
  private readonly red = inject(Red);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);

  readonly estado = computed(() =>
    estadoPermanente({
      conectado: this.red.conectado(),
      esperaWifi: this.red.enEsperaDeWifi(),
      enviando: this.cola.enviando(),
      pendientes: this.cola.pendientes(),
      rechazadas: this.cola.rechazadas(),
      fallo: this.cola.fallo(),
      ciudadano: this.sesion.usuario()?.rol === ROL_CIUDADANO,
      // La hora del último envío la dice ConfirmacionEnvio
      ultimoEnvio: null,
      ahora: 0,
    }),
  );

  constructor() {
    addIcons({ alertCircle, checkmarkCircle, cloudOfflineOutline, syncOutline, timeOutline, wifiOutline });
  }

  actuar(accion: EstadoFranja['accion']): void {
    const ciudadano = this.sesion.usuario()?.rol === ROL_CIUDADANO;
    if (accion === 'Revisar') void this.router.navigateByUrl(ciudadano ? '/ciudadano/mis-reportes' : '/pendientes');
    else void this.cola.sincronizar({ forzar: true });
  }
}
