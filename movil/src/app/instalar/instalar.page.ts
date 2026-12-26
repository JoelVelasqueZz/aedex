import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addCircleOutline, homeOutline, shareOutline } from 'ionicons/icons';
import { esIOS } from '../core/plataforma-web';
import { UiBoton } from '../ui';
import { UiCurvas } from '../ui/curvas';
import { UiLogo } from '../ui/logo';

/** A donde lleva «Instalar la app» de la portada en un iPhone o iPad: los pasos, antes de la bienvenida y de entrar. */
@Component({
  selector: 'app-instalar',
  imports: [IonContent, IonIcon, RouterLink, UiBoton, UiLogo, UiCurvas],
  styles: `
    h1, p { margin: 0; }
    .hoja { position: relative; display: flex; flex-direction: column; gap: var(--espacio-5); min-height: 100%;
      padding: calc(var(--espacio-7) + var(--espacio-5)) var(--espacio-5) var(--espacio-5); }
    ui-logo { width: 56px; height: 56px; color: var(--titulo); }
    h1 { font-size: var(--letra-titulo); line-height: 1.15; letter-spacing: -0.02em; text-wrap: balance; }
    ol { display: grid; margin: 0; padding: 0; list-style: none; }
    li { display: flex; align-items: center; gap: var(--espacio-4); padding: var(--espacio-4) 0; border-bottom: 1px solid var(--borde); font-size: var(--letra-cuerpo); line-height: 1.4; }
    li ion-icon { flex: none; font-size: var(--icono); color: var(--titulo); }
    li strong { color: var(--titulo); }
    .nota { font-size: var(--letra-detalle); color: var(--suave); }
    .hacer { display: grid; margin-top: auto; }
  `,
  template: `
    <ion-content>
      <div class="hoja ui-bienvenida">
        <ui-curvas />
        <ui-logo />
        <h1>Pon AEDEX en tu pantalla de inicio</h1>
        @if (ios) {
          <ol>
            <li><ion-icon name="share-outline" aria-hidden="true" /><span>En Safari, toca <strong>Compartir</strong>.</span></li>
            <li><ion-icon name="add-circle-outline" aria-hidden="true" /><span>Baja y elige <strong>Añadir a pantalla de inicio</strong>.</span></li>
            <li><ion-icon name="home-outline" aria-hidden="true" /><span>Toca <strong>Añadir</strong> y abre AEDEX desde ahí.</span></li>
          </ol>
        } @else {
          <p>En el menú del navegador, elige «Instalar app» o «Añadir a pantalla de inicio».</p>
        }
        <p class="nota">Hazlo antes de empezar: lo que guardes sin señal en el navegador no pasa a la app añadida.</p>
        <div class="hacer"><button uiBoton variante="secundario" routerLink="/">Usarla sin instalar</button></div>
      </div>
    </ion-content>
  `,
})
export class InstalarPage {
  protected readonly ios = esIOS();

  constructor() {
    addIcons({ addCircleOutline, homeOutline, shareOutline });
  }
}
