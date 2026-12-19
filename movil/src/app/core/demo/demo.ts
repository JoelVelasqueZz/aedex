import { Injectable, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

const CLAVE = 'demo';
export type OpcionDemo = 'datos' | 'sinSenal';

/** Interruptores del modo demostración (Ajustes). Se recuerdan entre recargas. */
@Injectable({ providedIn: 'root' })
export class Demo {
  readonly datos = signal(false);
  readonly sinSenal = signal(false);

  async cargar(): Promise<void> {
    const { value } = await Preferences.get({ key: CLAVE });
    const g: Partial<Record<OpcionDemo, boolean>> = JSON.parse(value ?? '{}');
    this.datos.set(!!g.datos);
    this.sinSenal.set(!!g.sinSenal);
  }

  async poner(opcion: OpcionDemo, valor: boolean): Promise<void> {
    this[opcion].set(valor);
    await Preferences.set({ key: CLAVE, value: JSON.stringify({ datos: this.datos(), sinSenal: this.sinSenal() }) });
  }
}
