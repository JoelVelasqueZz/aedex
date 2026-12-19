import { Component } from '@angular/core';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

/** Consejos generales. La app no diagnostica ni da tratamientos. */
@Component({
  selector: 'app-prevencion',
  imports: [IonContent, IonHeader, IonTitle, IonToolbar],
  styles: `
    h2 { margin: 0 0 var(--espacio-2); font-size: var(--letra-subtitulo); font-weight: 700; }
    ul { margin: 0; padding-inline-start: var(--espacio-5); }
    li, p { line-height: 1.5; }
    p { margin: 0; }
    .vt-tarjeta { margin-bottom: var(--espacio-4); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra"><ion-title>Prevención</ion-title></ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="vt-pagina">
        <section class="vt-tarjeta">
          <h2>El mosquito cría en agua quieta</h2>
          <p>Una vez por semana, revisa la casa y el patio.</p>
        </section>
        <section class="vt-tarjeta">
          <h2>Cada semana</h2>
          <ul>
            <li>Tapa bien los tanques y lava sus paredes con cepillo.</li>
            <li>Vacía floreros, platos de macetas y bebederos.</li>
            <li>Guarda bajo techo botellas, baldes y llantas, o desecha lo que no uses.</li>
            <li>Limpia las canaletas para que el agua corra.</li>
          </ul>
        </section>
        <section class="vt-tarjeta">
          <h2>Para evitar picaduras</h2>
          <ul>
            <li>Usa toldo al dormir y mallas en puertas y ventanas.</li>
            <li>Usa repelente siguiendo lo que dice su etiqueta.</li>
          </ul>
        </section>
        <section class="vt-tarjeta">
          <h2>Si tienes síntomas</h2>
          <p>Ante síntomas, acude a un centro de salud. Esta app no diagnostica ni reemplaza la atención médica.</p>
        </section>
      </div>
    </ion-content>
  `,
})
export class PrevencionPage {}
