import { Component, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { Sincronizador } from './cola/sincronizador';
import { ConfirmacionEnvio } from './componentes/confirmacion-envio';
import { PieDemo } from './componentes/pie-demo';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrl: 'app.component.scss',
  imports: [ConfirmacionEnvio, IonApp, IonRouterOutlet, PieDemo],
})
export class AppComponent {
  constructor() {
    void inject(Sincronizador).escucharRed();
  }
}
