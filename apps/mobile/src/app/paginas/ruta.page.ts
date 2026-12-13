import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList, IonNote, IonRefresher,
  IonRefresherContent, IonSelect, IonSelectOption, IonSpinner, IonText, IonTitle, IonToolbar,
} from '@ionic/angular';
import { Sincronizador } from '../cola/sincronizador';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';

@Component({
  selector: 'app-ruta',
  imports: [
    IonButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList, IonNote, IonRefresher,
    IonRefresherContent, IonSelect, IonSelectOption, IonSpinner, IonText, IonTitle, IonToolbar,
  ],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-title>Ruta del día</ion-title>
        <ion-buttons slot="end"><ion-button (click)="salir()">Salir</ion-button></ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refrescar($event)"><ion-refresher-content /></ion-refresher>

      <div class="ion-padding-horizontal">
        <ion-button expand="block" (click)="escanear()">Leer etiqueta</ion-button>
        @if (cola.pendientes() || cola.rechazadas()) {
          <ion-button expand="block" fill="outline" color="warning" (click)="verPendientes()">
            Pendientes: {{ cola.pendientes() }} por enviar, {{ cola.rechazadas() }} rechazadas
          </ion-button>
        }
      </div>
      @if (sinConexion()) {
        <ion-item color="warning"><ion-label>Sin conexión: se muestra la última ruta descargada.</ion-label></ion-item>
      }
      @if (error()) {
        <ion-text color="danger"><p class="ion-padding" role="alert">{{ error() }}</p></ion-text>
      }

      <ion-item>
        <ion-select label="Zona" [value]="zona()" (ionChange)="zona.set($event.detail.value)" interface="action-sheet" cancelText="Cancelar">
          <ion-select-option value="">Todas</ion-select-option>
          @for (z of zonas(); track z) { <ion-select-option [value]="z">{{ z }}</ion-select-option> }
        </ion-select>
      </ion-item>

      @if (cargando()) {
        <div class="ion-text-center ion-padding"><ion-spinner /></div>
      } @else {
        <ion-list>
          @for (t of visibles(); track t.objeto_id) {
            <ion-item>
              <ion-label>
                <h2>{{ nombre(t) }}</h2>
                <ion-note>{{ t.tipo }} · {{ t.zona_id }}</ion-note>
              </ion-label>
              <ion-button slot="end" fill="outline" (click)="inspeccionar(t)">Inspeccionar</ion-button>
            </ion-item>
          } @empty {
            <ion-item><ion-label>No hay trampas activas.</ion-label></ion-item>
          }
        </ion-list>
        <p class="ion-padding-horizontal">
          <ion-note>«Inspeccionar» es el canal manual, de último recurso: no valida la etiqueta.</ion-note>
        </p>
      }
    </ion-content>
  `,
})
export class RutaPage {
  private readonly trampas = inject(Trampas);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  readonly cola = inject(Sincronizador);

  readonly lista = signal<Trampa[]>([]);
  readonly zona = signal('');
  readonly cargando = signal(true);
  readonly sinConexion = signal(false);
  readonly error = signal('');
  readonly zonas = computed(() => [...new Set(this.lista().map((t) => t.zona_id))].sort());
  readonly visibles = computed(() => this.lista().filter((t) => !this.zona() || t.zona_id === this.zona()));
  readonly nombre = nombreTrampa;

  async ionViewWillEnter(): Promise<void> {
    await Promise.all([this.cargar(), this.cola.contar()]);
  }

  escanear(): void {
    void this.router.navigateByUrl('/escanear');
  }

  verPendientes(): void {
    void this.router.navigateByUrl('/pendientes');
  }

  async refrescar(evento: CustomEvent): Promise<void> {
    await this.cargar();
    (evento.target as HTMLIonRefresherElement).complete();
  }

  private async cargar(): Promise<void> {
    this.error.set('');
    try {
      const { lista, sinConexion } = await this.trampas.cargar();
      this.lista.set(lista);
      this.sinConexion.set(sinConexion);
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  inspeccionar(t: Trampa): void {
    void this.router.navigate(['/inspeccion', t.objeto_id], { queryParams: { canal: 'MANUAL' } });
  }

  async salir(): Promise<void> {
    await this.sesion.salir();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
