import { Injectable, computed, inject, signal } from '@angular/core';
import { Network } from '@capacitor/network';
import { Demo } from './demo';

/** Conexión de la app: la del teléfono, salvo que se esté simulando que no hay. */
@Injectable({ providedIn: 'root' })
export class Red {
  private readonly demo = inject(Demo);
  private readonly telefono = signal(true);
  readonly conectado = computed(() => this.telefono() && !this.demo.sinSenal());

  constructor() {
    void Network.addListener('networkStatusChange', ({ connected }) => this.telefono.set(connected));
    void this.comprobar();
  }

  async comprobar(): Promise<boolean> {
    this.telefono.set((await Network.getStatus()).connected);
    return this.conectado();
  }
}
