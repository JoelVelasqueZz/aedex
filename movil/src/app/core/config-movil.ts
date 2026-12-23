import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import { VERSION_APP } from './acerca';
import { urlApi } from './api';

const CLAVE = 'config-movil';

export interface ConfigMovil {
  versionMinima: string;
  versionRecomendada: string;
  mantenimiento: { activo: boolean; mensaje: string; hasta: string };
  /** Solo si Salud lo declara fuerte aparece la tarjeta de El Niño (nunca se atribuyen casos). */
  elNino: 'NO' | 'FUERTE';
  /** Contacto de ayuda; vacío: no se muestra la fila de ayuda. */
  contacto: string;
}

export const CONFIG_PREDETERMINADA: ConfigMovil = {
  versionMinima: '0.0.0',
  versionRecomendada: '0.0.0',
  mantenimiento: { activo: false, mensaje: '', hasta: '' },
  elNino: 'NO',
  contacto: '',
};

const VERSION = /^\d+(\.\d+){0,2}$/;
const texto = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const version = (v: unknown, otra: string): string => (typeof v === 'string' && VERSION.test(v) ? v : otra);

/** Lo que llegue (o lo guardado, de otra versión o dañado) se reduce a valores válidos; lo demás, a los seguros. */
export function normalizarConfig(crudo: unknown): ConfigMovil {
  const c = (crudo && typeof crudo === 'object' ? crudo : {}) as Record<string, unknown>;
  const m = (c['mantenimiento'] && typeof c['mantenimiento'] === 'object' ? c['mantenimiento'] : {}) as Record<string, unknown>;
  const p = CONFIG_PREDETERMINADA;
  return {
    versionMinima: version(c['versionMinima'], p.versionMinima),
    versionRecomendada: version(c['versionRecomendada'], p.versionRecomendada),
    mantenimiento: { activo: m['activo'] === true, mensaje: texto(m['mensaje'], 280), hasta: texto(m['hasta'], 40) },
    elNino: c['elNino'] === 'FUERTE' ? 'FUERTE' : 'NO',
    contacto: texto(c['contacto'], 120),
  };
}

/** -1, 0 o 1 según `a` sea menor, igual o mayor que `b` («1.10.0» > «1.9.0»). */
export function compararVersiones(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/**
 * Configuración de la app que publica el gateway (`GET /api/config/movil`): versión mínima,
 * mantenimiento, aviso de El Niño y contacto. Si no se puede leer se sigue con lo último
 * guardado y, sin nada guardado, con valores que nunca bloquean la app.
 */
@Injectable({ providedIn: 'root' })
export class ConfigMovilServicio {
  private readonly http = inject(HttpClient);
  private readonly actual = signal<ConfigMovil>(CONFIG_PREDETERMINADA);
  readonly config = this.actual.asReadonly();
  /** Versión instalada; se puede cambiar en las pruebas. */
  version = VERSION_APP;

  readonly actualizacionRequerida = computed(() => compararVersiones(this.version, this.actual().versionMinima) < 0);
  readonly actualizacionSugerida = computed(
    () => !this.actualizacionRequerida() && compararVersiones(this.version, this.actual().versionRecomendada) < 0,
  );
  readonly mantenimiento = computed(() => this.actual().mantenimiento);

  /** Solo espera a lo guardado: el arranque no depende de la red. */
  async cargar(): Promise<void> {
    try {
      this.actual.set(normalizarConfig(JSON.parse((await Preferences.get({ key: CLAVE })).value ?? '{}')));
    } catch {
      this.actual.set(CONFIG_PREDETERMINADA);
    }
    void this.refrescar();
  }

  async refrescar(): Promise<void> {
    try {
      const crudo = await firstValueFrom(this.http.get<unknown>(`${urlApi()}/api/config/movil`).pipe(timeout(8000)));
      const nueva = normalizarConfig(crudo);
      this.actual.set(nueva);
      await Preferences.set({ key: CLAVE, value: JSON.stringify(nueva) });
    } catch {
      // sin conexión o sin la ruta: se queda lo guardado
    }
  }
}
