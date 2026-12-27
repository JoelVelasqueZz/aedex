import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';

export interface InspeccionPropia {
  id: string;
  objeto_id: string;
  timestamp: string;
  formulario: { estado: 'CON_AGUA' | 'SECA'; huevos: number };
  fotos: string[];
}

export interface MisNumeros {
  hoy: number;
  semana: number;
  total: number;
  positivas: number;
  huevos: number;
}

/** Las inspecciones de quien tiene la sesión; el filtro lo pone el servidor, no la app. */
@Injectable({ providedIn: 'root' })
export class ApiHistorial {
  private readonly http = inject(HttpClient);
  private readonly base = () => `${urlApi()}/api/inspecciones`;

  lista(): Promise<InspeccionPropia[]> {
    return firstValueFrom(this.http.get<InspeccionPropia[]>(`${this.base()}?mias=true&tamano=100`).pipe(timeout(8000)));
  }

  /** Mis visitas con foto a una ovitrampa, de la más reciente a la más antigua. */
  conFoto(objetoId: string, tamano: number): Promise<InspeccionPropia[]> {
    const params = new URLSearchParams({ mias: 'true', con_foto: 'true', objeto_id: objetoId.toLowerCase(), tamano: String(tamano) });
    return firstValueFrom(this.http.get<InspeccionPropia[]>(`${this.base()}?${params}`).pipe(timeout(8000)));
  }

  /** Con el token, por eso no es una dirección para `img`. `mini`: la versión pequeña. */
  foto(id: string, fotoId: string, mini = false): Promise<Blob> {
    return firstValueFrom(this.http.get(`${this.base()}/${id}/fotos/${fotoId}${mini ? '?mini=true' : ''}`, { responseType: 'blob' }).pipe(timeout(30_000)));
  }

  numeros(): Promise<MisNumeros> {
    return firstValueFrom(this.http.get<MisNumeros>(`${this.base()}/mias/resumen`).pipe(timeout(8000)));
  }
}
