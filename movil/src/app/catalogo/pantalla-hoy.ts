import { DOCUMENT } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonFooter, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, cloudUploadOutline, ellipsisHorizontal, ellipsisHorizontalOutline, locationOutline, qrCodeOutline, sync, syncOutline, todayOutline, warningOutline, wifiOutline } from 'ionicons/icons';
import { UiBanner, UiBoton, UiChip, UiFila, UiPestanas, UiProgreso, UiTarjeta, type Pestana } from '../ui';
import { aplicarParametros } from './control';

const PESTANAS: Pestana[] = [
  { id: 'hoy', etiqueta: 'Hoy', icono: 'today-outline', iconoActivo: 'today-outline' },
  { id: 'escanear', etiqueta: 'Escanear', icono: 'qr-code-outline', iconoActivo: 'qr-code-outline' },
  { id: 'cola', etiqueta: 'Cola', icono: 'sync-outline', iconoActivo: 'sync', insignia: 2 },
  { id: 'mas', etiqueta: 'Más', icono: 'ellipsis-horizontal-outline', iconoActivo: 'ellipsis-horizontal' },
];

const SECTORES = [
  { nombre: 'Centro', por: 4, de: 12 },
  { nombre: 'Puerto Bolívar', por: 3, de: 9 },
  { nombre: 'Las Brisas', por: 2, de: 8 },
  { nombre: 'Machala norte', por: 3, de: 11 },
];

/** Resumen del día del técnico con datos de ejemplo. */
@Component({
  selector: 'app-pantalla-hoy',
  imports: [IonContent, IonFooter, IonIcon, UiBanner, UiBoton, UiChip, UiFila, UiPestanas, UiProgreso, UiTarjeta],
  template: `
    <ion-content>
      <header class="ui-cabecera">
        <div>
          <h1>Hoy</h1>
          <p>domingo 20 de diciembre</p>
        </div>
        <ui-chip tono="ok" icono="wifi-outline">Conectado</ui-chip>
      </header>
      <div class="ui-pagina">
        @if (sinRed()) {
          <ui-banner tono="sinred" accion="Reintentar">Sin conexión · 2 pendientes. Se envían solos cuando vuelva la señal.</ui-banner>
        }
        <ui-tarjeta destacada>
          <div>
            <span class="ui-cifra">12</span>
            <p class="ui-texto ui-suave">ovitrampas por leer, de 85 en tu ruta</p>
          </div>
          <ui-progreso [valor]="73 / 85" etiqueta="Ovitrampas leídas: 73 de 85" />
          <button uiBoton principal type="button">
            <ion-icon name="qr-code-outline" aria-hidden="true" />
            Escanear ovitrampa
          </button>
        </ui-tarjeta>

        <ui-tarjeta lista>
          <ui-fila icono="warning-outline" tono="aviso" titulo="3 sin lectura" detalle="Hace más de 7 días" enlace />
          <ui-fila icono="cloud-upload-outline" titulo="2 en la cola" detalle="Última sincronización a las 14:05" enlace />
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Ruta por sector</h2>
        <ui-tarjeta lista>
          @for (s of sectores; track s.nombre) {
            <ui-fila icono="location-outline" [titulo]="s.nombre" [detalle]="s.por + ' por leer de ' + s.de" enlace />
          }
        </ui-tarjeta>
      </div>
    </ion-content>
    <ion-footer>
      <ui-pestanas [pestanas]="pestanas" [activa]="activa()" (elegida)="activa.set($event)" />
    </ion-footer>
  `,
})
export class PantallaHoy {
  protected readonly pestanas = PESTANAS;
  protected readonly sectores = SECTORES;
  protected readonly activa = signal('hoy');
  protected readonly sinRed = signal(false);

  constructor() {
    const ruta = inject(ActivatedRoute).snapshot.queryParamMap;
    aplicarParametros(inject(DOCUMENT), ruta);
    this.sinRed.set(ruta.get('red') === '0');
    addIcons({ alertCircleOutline, cloudUploadOutline, ellipsisHorizontal, ellipsisHorizontalOutline, locationOutline, qrCodeOutline, sync, syncOutline, todayOutline, warningOutline, wifiOutline });
  }
}
