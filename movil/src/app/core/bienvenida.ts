import { Injectable, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

const CLAVE = 'bienvenida-vista';

/** Las tres pantallas de bienvenida se ven una sola vez, antes de la primera entrada. */
@Injectable({ providedIn: 'root' })
export class Bienvenida {
  private readonly hecha = signal(false);
  readonly vista = this.hecha.asReadonly();

  async cargar(): Promise<void> {
    this.hecha.set((await Preferences.get({ key: CLAVE })).value === 'true');
  }

  async marcar(): Promise<void> {
    this.hecha.set(true);
    await Preferences.set({ key: CLAVE, value: 'true' });
  }
}
