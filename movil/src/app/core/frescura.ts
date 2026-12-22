import { Injectable, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

const CLAVE = 'dato-fecha';

/** Cuándo se bajó por última vez algo del servidor: sin señal, la app dice de qué día son sus datos. */
@Injectable({ providedIn: 'root' })
export class Frescura {
  private readonly ultima = signal<Date | null>(null);
  readonly fecha = this.ultima.asReadonly();

  async cargar(): Promise<void> {
    const { value } = await Preferences.get({ key: CLAVE });
    const f = value ? new Date(value) : null;
    this.ultima.set(f && !Number.isNaN(f.getTime()) ? f : null);
  }

  async marcar(ahora = new Date()): Promise<void> {
    this.ultima.set(ahora);
    await Preferences.set({ key: CLAVE, value: ahora.toISOString() });
  }
}

/** «20/12, 14:05»: día y hora, sin segundos. */
export const fechaCorta = (f: Date): string =>
  new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(f);
