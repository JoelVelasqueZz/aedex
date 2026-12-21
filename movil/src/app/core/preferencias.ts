import { Injectable, computed, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { usarCalidadFoto } from '../inspeccion/calidad-foto';

export type CalidadFoto = 'normal' | 'ahorro';
export type EstadoInicialBandeja = 'RECIBIDO' | 'EN_REVISION' | 'POR_CORREGIR' | '';

export interface ValoresPreferencias {
  /** «Ahorro»: fotos más pequeñas, para gastar menos datos. */
  calidadFoto: CalidadFoto;
  /** Ciudadanía: «No publicar mi foto» ya marcado en cada reporte nuevo. */
  noPublicarFoto: boolean;
  /** Técnico: desde cuántos días sin lectura una ovitrampa pide atención. */
  diasSinLectura: 3 | 7 | 14;
  /** Supervisión: qué estado muestra la bandeja al abrirse. */
  estadoBandeja: EstadoInicialBandeja;
  /** Técnico: aviso local cuando hay ovitrampas sin lectura. */
  avisoSinLectura: boolean;
}

export const PREFERENCIAS_PREDETERMINADAS: ValoresPreferencias = {
  calidadFoto: 'normal',
  noPublicarFoto: false,
  diasSinLectura: 7,
  estadoBandeja: 'RECIBIDO',
  avisoSinLectura: false,
};

const CLAVE = 'preferencias';

const uno = <T>(valor: unknown, validos: readonly T[], porDefecto: T): T => (validos.includes(valor as T) ? (valor as T) : porDefecto);

/** Lo guardado puede venir de otra versión o estar dañado: se toma solo lo válido. */
export function normalizarPreferencias(guardado: unknown): ValoresPreferencias {
  const g = (guardado && typeof guardado === 'object' ? guardado : {}) as Record<string, unknown>;
  const p = PREFERENCIAS_PREDETERMINADAS;
  return {
    calidadFoto: uno(g['calidadFoto'], ['normal', 'ahorro'] as const, p.calidadFoto),
    noPublicarFoto: uno(g['noPublicarFoto'], [true, false], p.noPublicarFoto),
    diasSinLectura: uno(g['diasSinLectura'], [3, 7, 14] as const, p.diasSinLectura),
    estadoBandeja: uno(g['estadoBandeja'], ['RECIBIDO', 'EN_REVISION', 'POR_CORREGIR', ''] as const, p.estadoBandeja),
    avisoSinLectura: uno(g['avisoSinLectura'], [true, false], p.avisoSinLectura),
  };
}

/** Preferencias de uso que no son de apariencia ni de envío (esas están en Ajustes). Solo en este teléfono. */
@Injectable({ providedIn: 'root' })
export class Preferencias {
  private readonly valores = signal<ValoresPreferencias>({ ...PREFERENCIAS_PREDETERMINADAS });
  readonly calidadFoto = computed(() => this.valores().calidadFoto);
  readonly noPublicarFoto = computed(() => this.valores().noPublicarFoto);
  readonly diasSinLectura = computed(() => this.valores().diasSinLectura);
  readonly estadoBandeja = computed(() => this.valores().estadoBandeja);
  readonly avisoSinLectura = computed(() => this.valores().avisoSinLectura);

  async cargar(): Promise<void> {
    try {
      const { value } = await Preferences.get({ key: CLAVE });
      this.usar(normalizarPreferencias(value ? JSON.parse(value) : null));
    } catch {
      this.usar({ ...PREFERENCIAS_PREDETERMINADAS });
    }
  }

  async poner<K extends keyof ValoresPreferencias>(clave: K, valor: ValoresPreferencias[K]): Promise<void> {
    this.usar({ ...this.valores(), [clave]: valor });
    await Preferences.set({ key: CLAVE, value: JSON.stringify(this.valores()) });
  }

  private usar(v: ValoresPreferencias): void {
    this.valores.set(v);
    usarCalidadFoto(v.calidadFoto);
  }
}
