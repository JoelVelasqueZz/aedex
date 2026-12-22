import { HttpClient } from '@angular/common/http';
import { Injectable, Injector, inject, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from './api';

/** Los 14 cantones de El Oro: la misma lista cerrada que validan los servicios. */
export const CANTONES = [
  'Arenillas', 'Atahualpa', 'Balsas', 'Chilla', 'El Guabo', 'Huaquillas', 'Las Lajas',
  'Machala', 'Marcabelí', 'Pasaje', 'Piñas', 'Portovelo', 'Santa Rosa', 'Zaruma',
] as const;
export type Canton = (typeof CANTONES)[number];

export const esCanton = (v: unknown): v is Canton => typeof v === 'string' && (CANTONES as readonly string[]).includes(v);

const CLAVE = 'canton';

export type TendenciaCanton = 'SUBE' | 'BAJA' | 'ESTABLE';
export type OrigenCanton = 'SIMULADO' | 'CAMPO' | 'MIXTO';

export interface ResumenCanton {
  canton: Canton;
  /** Sin tendencia: faltan lecturas para comparar. */
  tendencia: TendenciaCanton | null;
  lecturas: number;
  origen: OrigenCanton | null;
}

/** Lee la respuesta de epi-service. Lo que no encaja se trata como «sin lecturas suficientes». */
export function interpretarCanton(crudo: unknown, canton: Canton): ResumenCanton {
  const r = (crudo ?? {}) as Record<string, any>;
  const t = ['SUBE', 'BAJA', 'ESTABLE'].includes(r['tendencia']) ? (r['tendencia'] as TendenciaCanton) : null;
  const actual = typeof r['lecturas']?.['actual'] === 'number' ? (r['lecturas']['actual'] as number) : 0;
  const origen = ['SIMULADO', 'CAMPO', 'MIXTO'].includes(r['origen']) ? (r['origen'] as OrigenCanton) : null;
  return { canton, tendencia: t, lecturas: actual, origen };
}

/** La frase de la tarjeta. Habla de huevos de ovitrampa, nunca de personas ni de casos. */
export function textoCanton(r: ResumenCanton): string {
  switch (r.tendencia) {
    case 'SUBE':
      return `Las ovitrampas de ${r.canton} recogieron más huevos que la semana pasada.`;
    case 'BAJA':
      return `Las ovitrampas de ${r.canton} recogieron menos huevos que la semana pasada.`;
    case 'ESTABLE':
      return `Las ovitrampas de ${r.canton} recogieron cerca de lo mismo que la semana pasada.`;
    default:
      return `Aún no hay lecturas suficientes de ovitrampas en ${r.canton} para comparar con la semana pasada.`;
  }
}

/** El cantón se elige en una lista: la app no usa el GPS para esto. Se guarda solo en el teléfono. */
@Injectable({ providedIn: 'root' })
export class CantonServicio {
  private readonly inyector = inject(Injector);
  private readonly actual = signal<Canton | null>(null);
  readonly elegido = this.actual.asReadonly();

  async cargar(): Promise<void> {
    const v = (await Preferences.get({ key: CLAVE })).value;
    this.actual.set(esCanton(v) ? v : null);
  }

  async elegir(canton: Canton | null): Promise<void> {
    this.actual.set(canton);
    if (canton) await Preferences.set({ key: CLAVE, value: canton });
    else await Preferences.remove({ key: CLAVE });
  }

  async resumen(canton: Canton): Promise<ResumenCanton> {
    const url = `${urlApi()}/api/epi/canton/semana?canton=${encodeURIComponent(canton)}`;
    // Se pide al usarse: quien solo recuerda el cantón no necesita la red
    const http = this.inyector.get(HttpClient);
    return interpretarCanton(await firstValueFrom(http.get<unknown>(url).pipe(timeout(10_000))), canton);
  }
}
