import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import {
  IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonText, IonTitle, IonToolbar,
} from '@ionic/angular';
import { mensajeError } from '../core/mensajes';
import { CANALES_LECTURA, CanalLectura, Lectura, canalesDisponibles } from '../etiquetas/canales';
import { parsearUrlEtiqueta } from '../etiquetas/url';

@Component({
  selector: 'app-escanear',
  imports: [FormsModule, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonText, IonTitle, IonToolbar],
  styles: `video { width: 100%; max-height: 50vh; background: #000; border-radius: 8px; } video[hidden] { display: none; }`,
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-buttons slot="start"><ion-back-button defaultHref="/ruta" /></ion-buttons>
        <ion-title>Leer etiqueta</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @for (c of canales(); track c.canal) {
        <ion-button expand="block" (click)="leer(c)" [disabled]="leyendo()">{{ c.titulo }}</ion-button>
      }
      <video #video playsinline muted [hidden]="!leyendo() || nativo"></video>
      @if (leyendo() && !nativo) {
        <ion-button expand="block" fill="outline" (click)="cancelar()">Cancelar</ion-button>
      }
      @if (error()) { <ion-text color="danger"><p role="alert">{{ error() }}</p></ion-text> }

      <form (ngSubmit)="usarUrl()">
        <ion-item>
          <ion-input label="Dirección impresa bajo el QR" labelPlacement="stacked" name="url" type="url"
            placeholder="https://vt.ec/t/…?s=…" [(ngModel)]="url" />
        </ion-item>
        <ion-button type="submit" expand="block" fill="outline">Usar esta dirección</ion-button>
      </form>
    </ion-content>
  `,
})
export class EscanearPage {
  private readonly registrados = inject(CANALES_LECTURA);
  private readonly router = inject(Router);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private lectura?: AbortController;

  readonly nativo = Capacitor.isNativePlatform();
  readonly canales = signal<CanalLectura[]>([]);
  readonly leyendo = signal(false);
  readonly error = signal('');
  url = '';

  async ionViewWillEnter(): Promise<void> {
    this.error.set('');
    this.url = '';
    this.canales.set(await canalesDisponibles(this.registrados));
  }

  ionViewWillLeave(): void {
    this.cancelar();
  }

  async leer(canal: CanalLectura): Promise<void> {
    this.error.set('');
    this.lectura = new AbortController();
    this.leyendo.set(true);
    try {
      const leida = await canal.leer({ video: this.video().nativeElement, señal: this.lectura.signal });
      if (leida) await this.abrir(leida);
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.leyendo.set(false);
    }
  }

  cancelar(): void {
    this.lectura?.abort();
  }

  async usarUrl(): Promise<void> {
    const etiqueta = parsearUrlEtiqueta(this.url);
    if (!etiqueta) return this.error.set('Esa dirección no es de una etiqueta (falta el identificador o la firma)');
    this.error.set('');
    // Es el contenido del QR escrito a mano, así que cuenta como canal QR
    await this.abrir({ ...etiqueta, canal: 'QR' });
  }

  private async abrir({ objetoId, firma, canal }: Lectura): Promise<void> {
    await this.router.navigate(['/inspeccion', objetoId], { queryParams: { canal, firma } });
  }
}
