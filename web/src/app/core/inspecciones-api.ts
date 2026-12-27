import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from './config';

export interface Inspeccion {
  id: string;
  objeto_id: string;
  tipo: string;
  zona_id: string;
  /** El panel no lo muestra ni lo exporta: es un dato de una persona. */
  tecnico_id: number;
  canal: string;
  timestamp: string;
  gps: { type: 'Point'; coordinates: [number, number] };
  validacion: { firma_ok: boolean; manual: boolean; en_geocerca: boolean; distancia_m: number; precision_gps_m?: number };
  formulario: { estado: string; huevos: number; observaciones?: string };
  fotos: string[];
  capturada_offline: boolean;
  recibido_en: string;
}

export interface FiltrosInspeccion {
  objeto_id?: string;
  con_foto?: boolean;
  tipo?: string;
  /** ISO, incluido. */
  desde?: string;
  /** ISO, excluido. */
  hasta?: string;
  /** Código de una parroquia, oficial o urbana. */
  parroquia?: string;
  pagina?: number;
  tamano: number;
}

@Injectable({ providedIn: 'root' })
export class InspeccionesApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);

  /** De la más reciente a la más antigua; la API no admite otro orden. */
  async listar({ objeto_id, con_foto, tipo, desde, hasta, parroquia, pagina = 1, tamano }: FiltrosInspeccion) {
    let params = new HttpParams();
    if (objeto_id) params = params.set('objeto_id', objeto_id);
    if (con_foto) params = params.set('con_foto', true);
    if (tipo) params = params.set('tipo', tipo);
    if (desde) params = params.set('desde', desde);
    if (hasta) params = params.set('hasta', hasta);
    if (parroquia) params = params.set('parroquia', parroquia);
    if (pagina > 1) params = params.set('pagina', pagina);
    params = params.set('tamano', tamano);
    const r = await firstValueFrom(
      this.http.get<Inspeccion[]>(this.config.api('/api/inspecciones'), { params, observe: 'response' }),
    );
    const items = r.body ?? [];
    return { items, total: Number(r.headers.get('X-Total-Count') ?? items.length) };
  }

  /** La foto exige el token, así que no sirve como `src` directo. `mini`: la versión pequeña. */
  foto(id: string, fotoId: string, mini = false) {
    const ruta = `/api/inspecciones/${encodeURIComponent(id)}/fotos/${encodeURIComponent(fotoId)}${mini ? '?mini=true' : ''}`;
    return firstValueFrom(this.http.get(this.config.api(ruta), { responseType: 'blob' }));
  }
}
