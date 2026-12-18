import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { Sesion } from '../core/sesion';

@Component({
  selector: 'app-sin-acceso',
  imports: [IonButton, IonContent, IonHeader, IonTitle, IonToolbar],
  styles: `p { margin: 0 0 var(--espacio-4); line-height: 1.5; }`,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra"><ion-title>Sin acceso</ion-title></ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="vt-pagina">
        <section class="vt-tarjeta">
          <p>
            Esta aplicación es para el personal de campo. Tu cuenta no tiene el rol de técnico, supervisión o administración.
          </p>
          <ion-button class="vt-principal" expand="block" (click)="salir()">Cerrar sesión</ion-button>
        </section>
      </div>
    </ion-content>
  `,
})
export class SinAccesoPage {
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);

  async salir(): Promise<void> {
    await this.sesion.salir();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
