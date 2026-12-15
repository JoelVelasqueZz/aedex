import { DatePipe } from '@angular/common';
import { Component, effect, inject, signal, untracked } from '@angular/core';
import {
  AlertController, IonButton, IonContent, IonHeader, IonIcon, IonSkeletonText, IonSpinner, IonTitle, IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircle, checkmarkDoneCircleOutline, timeOutline } from 'ionicons/icons';
import { Pendiente } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { FranjaSync } from '../componentes/franja-sync';
import { Visitas } from '../core/visitas';

@Component({
  selector: 'app-pendientes',
  imports: [
    DatePipe, FranjaSync, IonButton, IonContent, IonHeader, IonIcon, IonSkeletonText, IonSpinner, IonTitle, IonToolbar,
  ],
  styles: `
    ul { display: grid; gap: var(--vt-e2); margin: var(--vt-e2) 0 0; padding: 0; list-style: none; }
    h2 { margin: 0; font-size: var(--vt-cuerpo); font-weight: 700; overflow-wrap: anywhere; }
    p { margin: var(--vt-e1) 0 0; font-size: var(--vt-aux); }
    .motivo { font-size: var(--vt-cuerpo); }
    .acciones { display: grid; grid-template-columns: 1fr 1fr; gap: var(--vt-e1); margin-top: var(--vt-e2); }
    .acciones ion-button { margin: 0; }
    .descartar { --color: var(--vt-riesgo-critico-texto); }
    .vacio { padding: var(--vt-e3) var(--vt-e1); text-align: center; }
    .vacio ion-icon { font-size: 64px; color: var(--vt-acento-texto); }
    ion-skeleton-text { height: 16px; border-radius: 8px; }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-title>Pendientes</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="vt-pagina">
        @if (!cargado()) {
          <div class="vt-tarjeta" aria-label="Cargando">
            <ion-skeleton-text [animated]="true" style="width: 40%" />
            <ion-skeleton-text [animated]="true" style="width: 70%" />
          </div>
        } @else if (lista().length) {
          <ion-button expand="block" (click)="sincronizar()" [disabled]="sincronizador.enviando()">
            @if (sincronizador.enviando()) { <ion-spinner name="dots" /> } @else { Sincronizar ahora }
          </ion-button>
          <ul>
            @for (p of lista(); track p.id) {
              <li class="vt-tarjeta">
                <h2>{{ p.nombre }}</h2>
                <p class="vt-suave">{{ p.creado | date: 'dd/MM HH:mm' }}, {{ p.foto ? 'con foto' : 'sin foto' }}</p>
                @if (p.estado === 'rechazada') {
                  <p>
                    <span class="vt-chip vt-chip--critico"><ion-icon name="alert-circle" aria-hidden="true" />Rechazada</span>
                  </p>
                  <p class="motivo">{{ p.motivo }}</p>
                  <div class="acciones">
                    <ion-button fill="outline" (click)="reintentar(p)">Reintentar</ion-button>
                    <ion-button fill="outline" class="descartar" (click)="descartar(p)">Descartar</ion-button>
                  </div>
                } @else {
                  <p><span class="vt-chip"><ion-icon name="time-outline" aria-hidden="true" />Por enviar</span></p>
                }
              </li>
            }
          </ul>
        } @else {
          <div class="vacio">
            <ion-icon name="checkmark-done-circle-outline" aria-hidden="true" />
            <h2>Todo enviado. Buen trabajo.</h2>
            <p class="vt-suave">Las inspecciones que no puedan salir se quedarán aquí.</p>
          </div>
        }
      </div>
      <div slot="fixed" class="vt-flotantes"><app-franja-sync /></div>
    </ion-content>
  `,
})
export class PendientesPage {
  readonly sincronizador = inject(Sincronizador);
  private readonly alertas = inject(AlertController);
  private readonly visitas = inject(Visitas);
  readonly lista = signal<Pendiente[]>([]);
  readonly cargado = signal(false);

  constructor() {
    addIcons({ alertCircle, checkmarkDoneCircleOutline, timeOutline });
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
    this.cargado.set(true);
  }

  /** A mano envía aunque el ajuste diga «Solo con Wi-Fi». */
  async sincronizar(): Promise<void> {
    await this.sincronizador.sincronizar({ forzar: true });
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
    await this.visitas.quitar(p.usuario, p.id);
    await this.sincronizador.descartar(p.id);
    await this.cargar();
  }
}
