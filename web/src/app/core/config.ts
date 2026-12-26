import { Injectable } from '@angular/core';

export interface Proveedor {
  url: string;
  atribucion: string;
}

export interface Teselas {
  claro: Proveedor;
  oscuro: Proveedor;
  /** Se usa si el proveedor principal falla (por ejemplo, con un 429). */
  respaldo: Proveedor;
  maxZoom: number;
}

export interface ConfigApp {
  /** URL del gateway; vacía cuando el panel y la API comparten origen (Docker). */
  apiBase: string;
  tiles: Teselas;
  /** La app de campo en el navegador; sin ella, la vista pública no la enlaza. */
  appUrl?: string;
  /** La APK firmada para Android; sin ella, la vista pública no ofrece la descarga. */
  apkUrl?: string;
}

const enlace = (url: string, texto: string) => `<a href="${url}" target="_blank" rel="noopener">${texto}</a>`;
const OSM = `&copy; ${enlace('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}`;
const STADIA = [
  `&copy; ${enlace('https://stadiamaps.com/attribution/', 'Stadia Maps')}`,
  `&copy; ${enlace('https://openmaptiles.org/', 'OpenMapTiles')}`,
  OSM,
].join(' ');
const stadia = (estilo: string): Proveedor => ({
  url: `https://tiles.stadiamaps.com/tiles/${estilo}/{z}/{x}/{y}{r}.png`,
  atribucion: STADIA,
});

// Stadia admite localhost y 127.0.0.1 sin clave (uso académico). Nunca poner una clave aquí.
export const CONFIG_POR_DEFECTO: ConfigApp = {
  apiBase: 'http://127.0.0.1:8080',
  tiles: {
    claro: stadia('alidade_smooth'),
    oscuro: stadia('alidade_smooth_dark'),
    respaldo: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', atribucion: OSM },
    maxZoom: 19,
  },
};

/** Admite también el formato anterior: un solo proveedor `{url, atribucion, maxZoom}`. */
export function normalizarTiles(t: (Partial<Teselas> & Partial<Proveedor>) | undefined): Teselas {
  const base = CONFIG_POR_DEFECTO.tiles;
  if (t?.url) {
    const unico = { url: t.url, atribucion: t.atribucion ?? '' };
    return { claro: unico, oscuro: unico, respaldo: base.respaldo, maxZoom: t.maxZoom ?? base.maxZoom };
  }
  return { ...base, ...t };
}

/** Se lee de config.json al arrancar, para cambiarla sin recompilar. */
@Injectable({ providedIn: 'root' })
export class Config {
  valor: ConfigApp = CONFIG_POR_DEFECTO;

  async cargar(): Promise<void> {
    try {
      const r = await fetch('config.json', { cache: 'no-store' });
      if (r.ok) {
        const leida = await r.json();
        this.valor = { ...CONFIG_POR_DEFECTO, ...leida, tiles: normalizarTiles(leida.tiles) };
      }
    } catch {
      // sin archivo: valores por defecto
    }
  }

  api(ruta: string): string {
    return `${this.valor.apiBase}${ruta}`;
  }
}
