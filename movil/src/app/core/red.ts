import { Injectable, computed, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { ConnectionType, Network } from '@capacitor/network';
import { Ajustes, RedEnvio } from './ajustes';
import { Demo } from './demo/demo';

/**
 * Si el ajuste «Solo con Wi-Fi» detiene el envío. En el navegador no se sabe
 * qué tipo de red hay, así que el ajuste no se aplica.
 */
export function esperaWifi(d: { nativo: boolean; conectado: boolean; envio: RedEnvio; tipo: ConnectionType }): boolean {
  return d.nativo && d.conectado && d.envio === 'wifi' && d.tipo !== 'wifi';
}

/** Conexión de la app: la del teléfono, salvo que se esté simulando que no hay. */
@Injectable({ providedIn: 'root' })
export class Red {
  private readonly demo = inject(Demo);
  private readonly ajustes = inject(Ajustes);
  /** Se pueden cambiar en las pruebas (el plugin es un proxy). */
  nativo = Capacitor.isNativePlatform();
  leerRed = () => Network.getStatus();
  private readonly telefono = signal(true);
  private readonly tipo = signal<ConnectionType>('unknown');
  readonly conectado = computed(() => this.telefono() && !this.demo.sinSenal());
  /** Hay señal, pero solo de datos móviles y el técnico pidió enviar con Wi-Fi. */
  readonly enEsperaDeWifi = computed(() =>
    esperaWifi({ nativo: this.nativo, conectado: this.conectado(), envio: this.ajustes.envio(), tipo: this.tipo() }),
  );

  constructor() {
    void Network.addListener('networkStatusChange', ({ connected, connectionType }) => {
      this.telefono.set(connected);
      this.tipo.set(connectionType);
    });
    void this.comprobar();
  }

  async comprobar(): Promise<boolean> {
    const { connected, connectionType } = await this.leerRed();
    this.telefono.set(connected);
    this.tipo.set(connectionType);
    return this.conectado();
  }

  /** Mira la red en este momento y dice si el ajuste de Wi-Fi retiene el envío. */
  async retieneEnvio(): Promise<boolean> {
    await this.comprobar();
    return this.enEsperaDeWifi();
  }
}
