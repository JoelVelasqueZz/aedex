import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from '../../core/config';

export const TIPOS = {
  LLANTA: 'Llanta', TANQUE: 'Tanque', RECIPIENTE: 'Recipiente', MACETA_O_FLORERO: 'Maceta o florero',
  BOTELLA_O_LATA: 'Botella o lata', CANALETA: 'Canaleta', OTRO: 'Otro',
} as const;

export const ESTADOS = {
  RECIBIDO: 'Recibido', EN_REVISION: 'En revisión', POR_CORREGIR: 'Por corregir',
  ATENDIDO: 'Atendido', DESCARTADO: 'Descartado', ANULADO: 'Anulado',
} as const;

export const MOTIVOS = {
  TIPO_NO_COINCIDE: 'El tipo no coincide con la foto', UBICACION_DUDOSA: 'Ubicación dudosa', FOTO_NO_CLARA: 'Foto no clara',
  NO_ES_CRIADERO: 'No es un criadero', DUPLICADO: 'Duplicado', FUERA_DE_EL_ORO: 'Fuera de El Oro',
  VISITADO: 'Visitado por el equipo', RESUELTO_POR_EL_HOGAR: 'Resuelto por el hogar',
} as const;

/** Un reporte de la ciudadanía, sin autor. Llega también la ubicación: el panel no la usa. */
export interface ReporteCiudadano {
  id: string;
  tipo_criadero: keyof typeof TIPOS;
  canton?: string;
  estado: keyof typeof ESTADOS;
  motivo?: keyof typeof MOTIVOS;
  creado_en: string;
  simulado: boolean;
  ubicacion: { lat: number; lng: number };
  tiene_foto: boolean;
  revisor_id?: string;
}

export interface ResumenReportes {
  /** Sin los anulados. */
  total: number;
  anulados: number;
  por_canton: Record<string, number>;
}

export interface FiltrosReportes {
  estado?: string;
  /** Nombre del cantón. */
  canton?: string;
  parroquia?: string;
  /** Cursor: solo lo anterior a esta fecha. */
  antes?: string;
}

export const PAGINA = 50;

@Injectable({ providedIn: 'root' })
export class ReportesApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);

  /** De lo más reciente a lo más antiguo. */
  listar(filtros: FiltrosReportes) {
    let params = new HttpParams();
    for (const [clave, valor] of Object.entries(filtros)) if (valor) params = params.set(clave, valor);
    params = params.set('limite', PAGINA);
    return firstValueFrom(
      this.http.get<{ items: ReporteCiudadano[]; siguiente: string | null }>(this.config.api('/api/inspecciones/revision'), { params }),
    );
  }

  /** Cada vez que se pide queda registrado que alguien del equipo la vio: solo al abrir el reporte. */
  foto(id: string) {
    return firstValueFrom(this.http.get(this.config.api(`/api/inspecciones/revision/${encodeURIComponent(id)}/foto`), { responseType: 'blob' }));
  }

  resumen() {
    return firstValueFrom(this.http.get<ResumenReportes>(this.config.api('/api/inspecciones/revision/resumen')));
  }
}
