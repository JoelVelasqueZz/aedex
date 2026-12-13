import { Component, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { Sincronizador } from './cola/sincronizador';
import { ConfirmacionEnvio } from './componentes/confirmacion-envio';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [ConfirmacionEnvio, IonApp, IonRouterOutlet],
})
export class AppComponent {
  constructor() {
    void inject(Sincronizador).escucharRed();
  }
}
