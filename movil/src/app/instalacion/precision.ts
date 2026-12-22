import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

/** El mismo valor por defecto que INSTALACION_PRECISION_MAX_M en tag-service. */
export const PRECISION_POR_DEFECTO_M = 15;
const CLAVE = 'precision-max-m';

const valido = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

export const metrosTexto = (m: number): string => `${String(m).replace('.', ',')} m`;

/**
 * Error máximo del GPS para fijar la ubicación de una ovitrampa. Lo decide el servidor; el último
 * recibido se guarda para poder instalar sin señal.
 */
@Injectable({ providedIn: 'root' })
export class LimitePrecision {
  async leer(): Promise<number> {
    const guardado = Number((await Preferences.get({ key: CLAVE })).value);
    return valido(guardado) ? guardado : PRECISION_POR_DEFECTO_M;
  }

  async recordar(valor: unknown): Promise<void> {
    if (valido(valor)) await Preferences.set({ key: CLAVE, value: String(valor) });
  }
}
