import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';
import { Canton } from '../core/canton';
import { Posicion } from '../core/geo';
import { Reporte, TipoCriadero } from './reporte';

/** Lo que se puede cambiar de un reporte ya enviado: el PUT lo reemplaza entero. */
export interface CuerpoReporte {
  tipo_criadero: TipoCriadero;
  ubicacion: Posicion;
  canton?: Canton;
  publicar_foto?: boolean;
  ubicacion_aproximada?: boolean;
  version?: string;
}

/** Consulta y gestión de los reportes propios. El envío pasa por la cola. */
@Injectable({ providedIn: 'root' })
export class ApiReportes {
  private readonly http = inject(HttpClient);
  private readonly base = `${urlApi()}/api/inspecciones/reportes`;

  mios(): Promise<Reporte[]> {
    return firstValueFrom(this.http.get<Reporte[]>(`${this.base}/mios`).pipe(timeout(15_000)));
  }

  detalle(id: string): Promise<Reporte> {
    return firstValueFrom(this.http.get<Reporte>(`${this.base}/${id}`).pipe(timeout(15_000)));
  }

  /** La foto se pide con el token (por eso no es una etiqueta img con URL). */
  foto(id: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`${this.base}/${id}/foto`, { responseType: 'blob' }).pipe(timeout(30_000)));
  }

  /** Reemplaza tipo y ubicación (ya aproximada); la foto no cambia. */
  async corregir(id: string, cuerpo: CuerpoReporte): Promise<Reporte> {
    return firstValueFrom(this.http.put<Reporte>(`${this.base}/${id}`, cuerpo).pipe(timeout(15_000)));
  }

  /** No borra: el reporte queda anulado, sin foto y sin contar. */
  anular(id: string): Promise<Reporte> {
    return firstValueFrom(this.http.post<Reporte>(`${this.base}/${id}/anular`, {}).pipe(timeout(15_000)));
  }

  quitarFoto(id: string): Promise<Reporte> {
    return firstValueFrom(this.http.delete<Reporte>(`${this.base}/${id}/foto`).pipe(timeout(15_000)));
  }

  /** Borrado definitivo de todo lo propio. */
  async borrarTodos(): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.base}/mios`).pipe(timeout(30_000)));
  }
}
