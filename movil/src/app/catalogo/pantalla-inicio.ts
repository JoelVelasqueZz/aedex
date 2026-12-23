import { DOCUMENT } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonFooter, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { analyticsOutline, arrowUpOutline, cameraOutline, ellipsisHorizontal, ellipsisHorizontalOutline, homeOutline, listOutline, pulseOutline, speedometer, trendingUpOutline } from 'ionicons/icons';
import { UiBoton, UiChip, UiPestanas, UiSemaforo, UiTarjeta, type Pestana } from '../ui';
import { aplicarParametros } from './control';

export const PESTANAS_CIUDADANO: Pestana[] = [
  { id: 'inicio', etiqueta: 'Inicio', icono: 'home-outline', iconoActivo: 'home-outline' },
  { id: 'reportar', etiqueta: 'Reportar', icono: 'camera-outline', iconoActivo: 'camera-outline' },
  { id: 'mis', etiqueta: 'Mis reportes', icono: 'list-outline', iconoActivo: 'list-outline' },
  { id: 'mas', etiqueta: 'Más', icono: 'ellipsis-horizontal-outline', iconoActivo: 'ellipsis-horizontal' },
];

/** Inicio del ciudadano con datos de ejemplo: así se verá en H3 con los datos reales. */
@Component({
  selector: 'app-pantalla-inicio',
  imports: [IonContent, IonFooter, IonIcon, UiBoton, UiChip, UiPestanas, UiSemaforo, UiTarjeta],
  template: `
    <ion-content>
      <header class="ui-cabecera">
        <div>
          <h1>Inicio</h1>
          <p>Vigilancia del dengue en El Oro</p>
        </div>
      </header>
      <div class="ui-pagina">
        <ui-semaforo [nivel]="nivel()" contexto="El Oro, semana 48" [preliminar]="true" />

        <button uiBoton principal type="button">
          <ion-icon name="camera-outline" aria-hidden="true" />
          Reportar un criadero
        </button>

        <ui-tarjeta titulo="¿Por qué este color?">
          <ul class="ui-razones">
            <li>
              <ion-icon name="analytics-outline" aria-hidden="true" />
              Los casos de esta semana superan lo que se vio en la misma semana de años anteriores.
            </li>
            <li>
              <ion-icon name="trending-up-outline" aria-hidden="true" />
              Los casos de las últimas cuatro semanas van en aumento.
            </li>
            <li>
              <ion-icon name="pulse-outline" aria-hidden="true" />
              La temporada de lluvias favorece que el agua se acumule en patios y recipientes.
            </li>
          </ul>
          <p class="ui-texto ui-suave">
            Es una estimación con datos preliminares del Ministerio de Salud Pública: puede cambiar cuando se confirmen.
          </p>
        </ui-tarjeta>

        <ui-tarjeta titulo="Próximas semanas">
          <p class="ui-texto">Entre <strong>70 y 110 casos por semana</strong> en la provincia.</p>
          <div class="ui-rango" role="img" aria-label="Rango estimado de 70 a 110 casos por semana, en una escala de 0 a 150">
            <span class="ui-rango__banda" style="left: 46.6%; width: 26.7%"></span>
          </div>
          <div class="ui-rango__etiquetas"><span>0</span><span>150</span></div>
          <ui-chip>Estimación</ui-chip>
        </ui-tarjeta>

        <ui-tarjeta titulo="Tu cantón: Machala">
          <ui-chip tono="aviso" icono="warning-outline">SIMULADO</ui-chip>
          <div class="ui-flecha">
            <ion-icon name="arrow-up-outline" aria-hidden="true" />
            <p class="ui-texto">Las ovitrampas de Machala recogieron más huevos que la semana pasada.</p>
          </div>
          <p class="ui-texto ui-suave">Con 41 lecturas de ovitrampas. Los datos de las ovitrampas son de demostración.</p>
          <button uiBoton variante="texto" type="button">Cambiar cantón</button>
        </ui-tarjeta>

        <p class="ui-texto ui-suave">
          AEDEX no ofrece diagnóstico ni consejo médico. Fuentes: Ministerio de Salud Pública y OpenDengue.
        </p>
      </div>
    </ion-content>
    <ion-footer>
      <ui-pestanas [pestanas]="pestanas" [activa]="activa()" (elegida)="activa.set($event)" />
    </ion-footer>
  `,
})
export class PantallaInicio {
  protected readonly pestanas = PESTANAS_CIUDADANO;
  protected readonly activa = signal('inicio');
  protected readonly nivel = signal<'verde' | 'amarillo' | 'naranja' | 'rojo' | 'sin-datos'>('rojo');

  constructor() {
    aplicarParametros(inject(DOCUMENT), inject(ActivatedRoute).snapshot.queryParamMap);
    const nivel = inject(ActivatedRoute).snapshot.queryParamMap.get('nivel');
    if (nivel) this.nivel.set(nivel as 'verde');
    addIcons({ analyticsOutline, arrowUpOutline, cameraOutline, ellipsisHorizontal, ellipsisHorizontalOutline, homeOutline, listOutline, pulseOutline, speedometer, trendingUpOutline });
  }
}
