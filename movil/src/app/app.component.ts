import { Component, effect, inject, untracked } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { Sincronizador } from './cola/sincronizador';
import { Bloqueo } from './componentes/bloqueo';
import { ConfirmacionEnvio } from './componentes/confirmacion-envio';
import { PieDemo } from './componentes/pie-demo';
import { Avisos } from './core/avisos';
import { ConfigMovilServicio } from './core/config-movil';
import { Red } from './core/red';
import { Volver } from './core/volver';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrl: 'app.component.scss',
  imports: [Bloqueo, ConfirmacionEnvio, IonApp, IonRouterOutlet, PieDemo],
})
export class AppComponent {
  constructor() {
    const cola = inject(Sincronizador);
    const avisos = inject(Avisos);
    const config = inject(ConfigMovilServicio);
    const red = inject(Red);
    void cola.escucharRed();
    inject(Volver).escuchar();

    // Al volver la señal se vuelve a leer la configuración (versión mínima, mantenimiento)
    effect(() => {
      if (red.conectado()) untracked(() => void config.refrescar());
    });

    // Lo que le pasa a la cola queda en la bandeja de avisos; los contadores de arranque no cuentan
    let rechazadas = -1;
    let ultimo: number | null = null;
    effect(() => {
      const r = cola.rechazadas();
      const enviado = cola.ultimoEnvio();
      untracked(() => {
        if (rechazadas >= 0 && r > rechazadas) {
          const n = r - rechazadas;
          void avisos.agregar({ tono: 'alerta', titulo: n === 1 ? 'Un envío fue rechazado' : `${n} envíos fueron rechazados`, texto: 'Revisa el motivo en la cola, corrígelo o descártalo.' });
        }
        if (enviado !== null && enviado !== ultimo) {
          void avisos.agregar({ tono: 'ok', titulo: 'Se envió lo pendiente', texto: 'Los reportes o inspecciones guardados llegaron al servidor.' });
        }
        rechazadas = r;
        ultimo = enviado;
      });
    });
  }
}
