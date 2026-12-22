import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from './api';
import { Demo } from './demo/demo';

/** Cuándo se leyó por última vez cada ovitrampa activa. Sin autor ni resultado: solo la fecha. */
export interface UltimaLectura {
  objeto_id: string;
  nombre: string | null;
  zona_id: string;
  ultima_lectura: string | null;
  /** Solo en las instaladas con su QR: desde cuándo está en su sitio. */
  instalada_en?: string;
}

/** Días sin lectura a partir de los cuales una ovitrampa pide atención (se podrá cambiar en Ajustes). */
export const DIAS_SIN_LECTURA = 7;
const DIA = 86_400_000;

/** Días enteros desde la lectura, o null si nunca se leyó. Una fecha futura cuenta como hoy. */
export function diasDesde(iso: string | null, ahora: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((ahora.getTime() - t) / DIA));
}

export interface SinLectura extends UltimaLectura {
  /** Desde la última lectura o, si no hay, desde que se instaló; null si no se sabe. */
  dias: number | null;
}

/** Las que llevan más de `dias` sin lectura: primero las nunca leídas y luego las más antiguas. */
export function sinLectura(lista: readonly UltimaLectura[], dias: number, ahora: Date): SinLectura[] {
  return lista
    .map((l) => ({ ...l, dias: diasDesde(l.ultima_lectura ?? l.instalada_en ?? null, ahora) }))
    .filter((l) => l.dias === null || l.dias > dias)
    .sort((a, b) => (b.dias ?? Infinity) - (a.dias ?? Infinity) || a.objeto_id.localeCompare(b.objeto_id));
}

export function textoHace(dias: number | null): string {
  if (dias === null) return 'Nunca leída';
  if (dias === 0) return 'Leída hoy';
  return dias === 1 ? 'Hace 1 día' : `Hace ${dias} días`;
}

/** Lo mismo para la lista «Sin lectura»: una instalada y nunca leída cuenta desde su instalación. */
export const textoAtraso = (l: SinLectura): string =>
  l.ultima_lectura === null && l.dias !== null ? `Instalada ${textoUltima(l.dias)}, nunca leída` : textoHace(l.dias);

/** Para dentro de una frase: «hoy», «hace 9 días», «nunca». */
export const textoUltima = (dias: number | null): string => (dias === null ? 'nunca' : dias === 0 ? 'hoy' : dias === 1 ? 'hace 1 día' : `hace ${dias} días`);

const esLectura = (x: unknown): x is UltimaLectura => {
  const l = x as UltimaLectura;
  return !!l && typeof l.objeto_id === 'string' && typeof l.zona_id === 'string' && (l.ultima_lectura === null || typeof l.ultima_lectura === 'string');
};

const CLAVE = 'ultimas-lecturas';

/** Descarga las últimas lecturas; sin señal, usa la copia del teléfono y dice de cuándo es. */
@Injectable({ providedIn: 'root' })
export class Lecturas {
  private readonly http = inject(HttpClient);
  private readonly demo = inject(Demo);
  readonly lista = signal<UltimaLectura[]>([]);
  /** Cuándo se bajó lo que se ve; null si es de ahora. */
  readonly copiaDe = signal<Date | null>(null);
  readonly error = signal(false);

  async cargar(): Promise<void> {
    // Los datos de demostración no tienen lecturas en el servidor
    if (this.demo.datos()) {
      this.lista.set([]);
      this.copiaDe.set(null);
      return;
    }
    try {
      const crudo = await firstValueFrom(this.http.get<unknown>(`${urlApi()}/api/trampas/ultimas-lecturas`).pipe(timeout(10_000)));
      const lista = Array.isArray(crudo) ? crudo.filter(esLectura) : [];
      this.lista.set(lista);
      this.copiaDe.set(null);
      this.error.set(false);
      await Preferences.set({ key: CLAVE, value: JSON.stringify({ lista, guardadoEn: new Date().toISOString() }) });
    } catch {
      this.error.set(true);
      await this.leerCopia();
    }
  }

  private async leerCopia(): Promise<void> {
    try {
      const g = JSON.parse((await Preferences.get({ key: CLAVE })).value ?? 'null') as { lista: unknown[]; guardadoEn: string } | null;
      const cuando = g ? new Date(g.guardadoEn) : null;
      if (g && Array.isArray(g.lista) && cuando && !Number.isNaN(cuando.getTime())) {
        this.lista.set(g.lista.filter(esLectura));
        this.copiaDe.set(cuando);
      }
    } catch {
      // la copia no sirve: se queda lo que hubiera
    }
  }
}
