import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { Canton } from '../core/canton';
import { Posicion } from '../core/geo';
import { aproximar } from './reporte';

/** De dónde sale la ubicación de un reporte. Solo GPS es una medición; las otras son aproximadas. */
export type OrigenUbicacion = 'GPS' | 'ULTIMA' | 'CANTON';

/** Cuánto esperar al GPS antes de ofrecer alternativas. */
export const ESPERA_GPS_MS = 12_000;

/**
 * Centro aproximado de cada cantón. Sirve cuando no hay GPS ni ubicación guardada: el reporte queda
 * en el cantón, no en el punto exacto (se marca «aproximada» en el teléfono).
 */
export const CENTROS_CANTON: Record<Canton, Posicion> = {
  Arenillas: { lat: -3.553, lng: -80.067 },
  Atahualpa: { lat: -3.683, lng: -79.667 },
  Balsas: { lat: -3.767, lng: -79.817 },
  Chilla: { lat: -3.583, lng: -79.617 },
  'El Guabo': { lat: -3.233, lng: -79.833 },
  Huaquillas: { lat: -3.477, lng: -80.231 },
  'Las Lajas': { lat: -3.867, lng: -79.983 },
  Machala: { lat: -3.258, lng: -79.955 },
  Marcabelí: { lat: -3.783, lng: -79.917 },
  Pasaje: { lat: -3.327, lng: -79.804 },
  Piñas: { lat: -3.678, lng: -79.678 },
  Portovelo: { lat: -3.717, lng: -79.617 },
  'Santa Rosa': { lat: -3.45, lng: -79.967 },
  Zaruma: { lat: -3.691, lng: -79.612 },
};

export interface UbicacionGuardada {
  pos: Posicion;
  /** Milisegundos desde 1970. */
  t: number;
}

const CLAVE = 'ultima-ubicacion';

/**
 * La última ubicación medida con GPS, ya redondeada a unos 100 m (la exacta no se guarda). Solo se
 * queda en este teléfono y se borra al eliminar la cuenta.
 */
@Injectable({ providedIn: 'root' })
export class UltimaUbicacion {
  async guardar(pos: Posicion, ahora = Date.now()): Promise<void> {
    await Preferences.set({ key: CLAVE, value: JSON.stringify({ pos: aproximar(pos), t: ahora } satisfies UbicacionGuardada) });
  }

  async leer(): Promise<UbicacionGuardada | null> {
    try {
      const v = JSON.parse((await Preferences.get({ key: CLAVE })).value ?? 'null') as UbicacionGuardada | null;
      const ok = v && Number.isFinite(v.pos?.lat) && Number.isFinite(v.pos?.lng) && Number.isFinite(v.t);
      return ok ? v : null;
    } catch {
      return null;
    }
  }
}

/** «hace 5 min», «hace 3 h», «hace 2 días». */
export function hace(t: number, ahora = Date.now()): string {
  const min = Math.max(0, Math.round((ahora - t) / 60_000));
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
  const d = Math.round(h / 24);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
}

/** Lo que dice la pantalla de revisión sobre la ubicación. */
export function textoUbicacion(origen: OrigenUbicacion | undefined, canton: Canton | null): string {
  if (origen === 'ULTIMA') return 'Aproximada: última ubicación conocida';
  if (origen === 'CANTON') return `Aproximada: centro de ${canton ?? 'tu cantón'}`;
  return 'Zona de unos 100 m';
}
