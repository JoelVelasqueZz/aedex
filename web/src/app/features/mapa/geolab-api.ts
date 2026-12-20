import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from '../../core/config';
import { Umbrales } from './simbologia';
import { Cercano, Densidad, Geobase, Intervencion, RadioDeFoco } from './tipos';

/** Radio de intervención ante un foco, en metros. */
export const RADIO_M = 200;

@Injectable({ providedIn: 'root' })
export class GeolabApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);

  private pedir<T>(ruta: string, params: Record<string, string> = {}): Promise<T> {
    // A mano para que las fechas lleguen con su zona horaria bien codificada
    const consulta = Object.entries(params)
      .map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%3A/g, ':')}`)
      .join('&');
    const union = ruta.includes('?') ? '&' : '?';
    return firstValueFrom(this.http.get<T>(this.config.api(`/api/${ruta}${consulta ? union + consulta : ''}`)));
  }

  private async datos<T>(ruta: string, params?: Record<string, string>): Promise<T> {
    return (await this.pedir<{ datos: T }>(ruta, params)).datos;
  }

  geobase(params: Record<string, string>) {
    return this.pedir<Geobase>('geolab/geojson?capas=barrios,viviendas,ovitrampas,focos', params);
  }

  /** Todos los focos con su fecha y sus huevos. */
  focos() {
    return this.pedir<Geobase>('geolab/geojson?capas=focos');
  }

  /** Solo el periodo: la coropleta compara todos los barrios. */
  densidad({ desde, hasta }: Record<string, string>) {
    const periodo: Record<string, string> = {};
    if (desde) periodo['desde'] = desde;
    if (hasta) periodo['hasta'] = hasta;
    return this.datos<Densidad[]>('geolab/barrios/densidad', periodo);
  }

  umbrales() {
    return this.pedir<Umbrales>('notificaciones/umbrales');
  }

  viviendasDeFoco(id: string) {
    return this.datos<RadioDeFoco>(`geolab/focos/${encodeURIComponent(id)}/viviendas`, { radio: String(RADIO_M) });
  }

  intervencion(canton?: string) {
    return this.datos<Intervencion>('geolab/intervencion', { radio: String(RADIO_M), ...(canton && { canton }) });
  }

  cercanas(lng: number, lat: number, limite: number) {
    return this.datos<Cercano[]>('geolab/ovitrampas/cercanas', {
      lng: lng.toFixed(6),
      lat: lat.toFixed(6),
      limite: String(limite),
    });
  }
}
