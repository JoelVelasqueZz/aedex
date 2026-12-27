import { Injectable, inject } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { ColaInspecciones } from '../cola/cola';
import { CLAVE_ASIGNADAS } from './parroquias';

/** Copias que se pueden volver a descargar y marcas de lo ya enviado. */
const CACHE = ['ruta', 'ruta-demo', 'zonas', 'zonas-demo', 'parroquias'];
const VISITAS = 'visitas:';

export interface ResumenLocal {
  /** Sin enviar o rechazadas: nunca se borran desde aquí. */
  sinEnviar: number;
}

/**
 * «Borrar datos guardados» de Ajustes. Quita la ruta, los nombres de zona y parroquia y las parroquias asignadas
 * que se descargaron, y las marcas de «Visitada» (lo ya enviado). La cola de inspecciones sin enviar,
 * la sesión y los ajustes no se tocan.
 */
@Injectable({ providedIn: 'root' })
export class DatosLocales {
  private readonly cola = inject(ColaInspecciones);

  async resumen(): Promise<ResumenLocal> {
    return { sinEnviar: (await this.cola.listar()).length };
  }

  async borrarCacheYEnviados(): Promise<void> {
    const { keys } = await Preferences.keys();
    const borrar = keys.filter((k) => CACHE.includes(k) || k.startsWith(VISITAS) || k.startsWith(CLAVE_ASIGNADAS));
    await Promise.all(borrar.map((key) => Preferences.remove({ key })));
    await this.cola.borrarEnviadas();
  }
}
