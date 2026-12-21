import { Injectable, computed, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

const CLAVE = 'avisos';
const MAXIMO = 50;

export interface AvisoLocal {
  id: string;
  tono: 'ok' | 'alerta' | 'info';
  titulo: string;
  texto: string;
  /** ISO. */
  fecha: string;
  leido: boolean;
}

/** Lo reciente se ve primero y no hay más de 50. */
export function recortar(lista: AvisoLocal[]): AvisoLocal[] {
  return [...lista].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, MAXIMO);
}

function validos(crudo: unknown): AvisoLocal[] {
  if (!Array.isArray(crudo)) return [];
  return crudo.filter(
    (a): a is AvisoLocal =>
      !!a && typeof a.id === 'string' && typeof a.titulo === 'string' && typeof a.texto === 'string' && typeof a.fecha === 'string' &&
      ['ok', 'alerta', 'info'].includes(a.tono),
  ).map((a) => ({ ...a, leido: a.leido === true }));
}

/**
 * Bandeja de avisos de este teléfono: lo que la app quiere decirte (un reporte enviado, uno
 * rechazado). No hay notificaciones del servidor ni datos de salud; se guarda solo aquí.
 */
@Injectable({ providedIn: 'root' })
export class Avisos {
  private readonly datos = signal<AvisoLocal[]>([]);
  readonly lista = this.datos.asReadonly();
  readonly sinLeer = computed(() => this.datos().filter((a) => !a.leido).length);

  async cargar(): Promise<void> {
    try {
      this.datos.set(recortar(validos(JSON.parse((await Preferences.get({ key: CLAVE })).value ?? '[]'))));
    } catch {
      this.datos.set([]);
    }
  }

  async agregar(a: Pick<AvisoLocal, 'tono' | 'titulo' | 'texto'>, ahora = new Date()): Promise<void> {
    const nuevo: AvisoLocal = { ...a, id: `${ahora.getTime()}-${Math.random().toString(36).slice(2, 7)}`, fecha: ahora.toISOString(), leido: false };
    await this.guardar(recortar([nuevo, ...this.datos()]));
  }

  async marcarLeidos(): Promise<void> {
    if (!this.sinLeer()) return;
    await this.guardar(this.datos().map((a) => ({ ...a, leido: true })));
  }

  async vaciar(): Promise<void> {
    await this.guardar([]);
  }

  private async guardar(lista: AvisoLocal[]): Promise<void> {
    this.datos.set(lista);
    await Preferences.set({ key: CLAVE, value: JSON.stringify(lista) });
  }
}
