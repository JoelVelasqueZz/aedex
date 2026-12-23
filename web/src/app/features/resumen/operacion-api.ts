import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from '../../core/config';

export type Origen = 'SIMULADO' | 'CAMPO' | 'MIXTO';

export interface Ranking {
  semana: string;
  /** «mongodb» cuando Redis no respondió. */
  calculado_con: 'redis' | 'mongodb';
  zonas: {
    zona_id: string;
    zona_nombre: string | null;
    /** Cantón de la zona. */
    parroquia?: string | null;
    indice_positividad: number;
    ovitrampas_leidas: number;
    ovitrampas_positivas: number;
    origen: Origen;
  }[];
  sin_lecturas: { zona_id: string; zona_nombre: string | null }[];
}

export interface Cifras {
  activas: number;
  visitadas: number;
  porcentaje: number | null;
}

export interface Cobertura {
  semana: string;
  calculado_con: 'redis' | 'mongodb';
  total: Cifras;
  zonas: (Cifras & { zona_id: string })[];
}

export interface Participacion {
  semana: string;
  calculado_con: 'redis' | 'mongodb';
  aproximado: boolean;
  unicos: number;
  semana_anterior: { semana: string; unicos: number };
  ultimas_4_semanas: number;
  origen: Origen | null;
}

@Injectable({ providedIn: 'root' })
export class OperacionApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);

  ranking = (semana: string) => this.pedir<Ranking>(`/api/epi/ranking?semana=${semana}`);
  cobertura = (semana: string) => this.pedir<Cobertura>(`/api/trampas/cobertura?semana=${semana}`);
  participacion = (semana: string) => this.pedir<Participacion>(`/api/inspecciones/participacion?semana=${semana}`);
  zonas = () => this.pedir<{ id: string; nombre: string; parroquia?: string }[]>('/api/zonas');

  private pedir<T>(ruta: string) {
    return firstValueFrom(this.http.get<T>(this.config.api(ruta)));
  }
}
