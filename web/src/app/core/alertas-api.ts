import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from './config';
import type { SeveridadAlerta } from './preferencias';

export type Regla = 'OVITRAMPA_POSITIVA' | 'CRIADERO_CON_HUEVOS' | 'ZONA_REINCIDENTE';

/** Como sale de notification-service (vista.ts): sin técnico, correo ni ubicación. */
export interface Alerta {
  id: string;
  regla: Regla;
  severidad: SeveridadAlerta;
  zona_id: string;
  inspeccion_id: string;
  objeto_id?: string;
  huevos?: number;
  /** Solo ZONA_REINCIDENTE. */
  ovitrampas?: number;
  semana?: string;
  mensaje: string;
  ocurrida_en: string;
  creada_en: string;
}

export interface Pagina {
  items: Alerta[];
  total: number;
}

export interface Trampa {
  objeto_id: string;
  nombre?: string;
  tipo: string;
  estado?: string;
  zona_id: string;
  ubicacion: { coordinates: [number, number] };
  /** Código de la parroquia oficial en la que está. */
  parroquia_id?: string;
  /** Código de la urbana, una parte de la anterior. */
  urbana_id?: string;
}

@Injectable({ providedIn: 'root' })
export class AlertasApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);

  private pedir<T>(ruta: string, params?: HttpParams) {
    return firstValueFrom(this.http.get<T>(this.config.api(`/api/${ruta}`), { params }));
  }

  /** De la más nueva a la más antigua. La API solo filtra por severidad y zona. */
  listar({ severidad, zona_id, pagina = 1, tamano = 20 }: { severidad?: SeveridadAlerta; zona_id?: string; pagina?: number; tamano?: number }) {
    let params = new HttpParams();
    if (severidad) params = params.set('severidad', severidad);
    if (zona_id) params = params.set('zona_id', zona_id);
    if (pagina > 1) params = params.set('pagina', pagina);
    return this.pedir<Pagina>('notificaciones', params.set('tamano', tamano));
  }

  umbrales() {
    return this.pedir<{ media: number; alta: number }>('notificaciones/umbrales');
  }

  zonas() {
    return this.pedir<{ id: string; nombre: string; parroquia?: string }[]>('zonas');
  }

  /** Las activas; las demás solo si se dice el estado. */
  trampas(estado?: 'INACTIVO' | 'RETIRADO') {
    return this.pedir<Trampa[]>('trampas', estado && new HttpParams().set('estado', estado));
  }
}
