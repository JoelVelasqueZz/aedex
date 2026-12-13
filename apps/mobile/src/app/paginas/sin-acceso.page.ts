import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { Sesion } from '../core/sesion';

@Component({
  selector: 'app-sin-acceso',
  imports: [IonButton, IonContent, IonHeader, IonTitle, IonToolbar],
  template: `
    <ion-header>
      <ion-toolbar color="primary"><ion-title>Sin acceso</ion-title></ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <p>Esta aplicación es para el personal de campo. Su cuenta no tiene el rol de técnico, supervisor o administrador.</p>
      <ion-button expand="block" (click)="salir()">Cerrar sesión</ion-button>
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
