import { DatePipe } from '@angular/common';
import { Component, effect, inject, signal, untracked } from '@angular/core';
import {
  AlertController, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList, IonNote,
  IonText, IonTitle, IonToolbar,
} from '@ionic/angular';
import { Pendiente } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';

@Component({
  selector: 'app-pendientes',
  imports: [DatePipe, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList, IonNote, IonText, IonTitle, IonToolbar],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-buttons slot="start"><ion-back-button defaultHref="/ruta" /></ion-buttons>
        <ion-title>Pendientes</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="ion-padding-horizontal">
        <ion-button expand="block" (click)="sincronizar()">Sincronizar ahora</ion-button>
      </div>
      <ion-list>
        @for (p of lista(); track p.id) {
          <ion-item>
            <ion-label class="ion-text-wrap">
              <h2>{{ p.nombre }}</h2>
              <ion-note>{{ p.creado | date: 'dd/MM HH:mm' }} · {{ p.foto ? 'con foto' : 'sin foto' }}</ion-note>
              @if (p.estado === 'rechazada') {
                <p><ion-text color="danger">Rechazada: {{ p.motivo }}</ion-text></p>
              } @else {
                <p>Por enviar</p>
              }
            </ion-label>
            @if (p.estado === 'rechazada') {
              <ion-button slot="end" fill="clear" (click)="reintentar(p)">Reintentar</ion-button>
              <ion-button slot="end" fill="clear" color="danger" (click)="descartar(p)">Descartar</ion-button>
            }
          </ion-item>
        } @empty {
          <ion-item><ion-label>No hay nada pendiente de enviar.</ion-label></ion-item>
        }
      </ion-list>
    </ion-content>
  `,
})
export class PendientesPage {
  private readonly sincronizador = inject(Sincronizador);
  private readonly alertas = inject(AlertController);
  readonly lista = signal<Pendiente[]>([]);

  constructor() {
    // Se refresca cuando el envío en segundo plano cambia los contadores
    effect(() => {
      this.sincronizador.pendientes();
      this.sincronizador.rechazadas();
      untracked(() => void this.cargar());
    });
  }

  async ionViewWillEnter(): Promise<void> {
    await this.cargar();
  }

  private async cargar(): Promise<void> {
    this.lista.set(await this.sincronizador.propias());
  }

  async sincronizar(): Promise<void> {
    await this.sincronizador.sincronizar();
    await this.cargar();
  }

  async reintentar(p: Pendiente): Promise<void> {
    await this.sincronizador.reintentar(p.id);
    await this.cargar();
  }

  async descartar(p: Pendiente): Promise<void> {
    const alerta = await this.alertas.create({
      header: 'Descartar inspección',
      message: `Se borrará la inspección de ${p.nombre} y su foto. No se puede deshacer.`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Descartar', role: 'destructive' }],
    });
    await alerta.present();
    if ((await alerta.onDidDismiss()).role !== 'destructive') return;
    await this.sincronizador.descartar(p.id);
    await this.cargar();
  }
}
