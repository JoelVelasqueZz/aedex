import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from './config';

export interface Asignacion {
  tecnico_id: number;
  /** Códigos de parroquia, oficiales o urbanas. */
  parroquias: string[];
  /** null: carga inicial. */
  asignado_por: number | null;
  actualizado_en: string;
}

/** Parroquias de cada técnico, en inspection-service. En la app deciden qué ovitrampas ve primero. */
@Injectable({ providedIn: 'root' })
export class AsignacionesApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(Config).api('/api/asignaciones');

  listar = () => firstValueFrom(this.http.get<Asignacion[]>(this.url));
  asignar = (tecnico: number, parroquias: string[]) => firstValueFrom(this.http.put<Asignacion>(`${this.url}/${tecnico}`, { parroquias }));
}
