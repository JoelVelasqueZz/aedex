import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';
import { Canton } from '../core/canton';
import { Posicion } from '../core/geo';
import { Reporte, TipoCriadero } from './reporte';

/** Consulta y borrado de los reportes propios. El envío pasa por la cola. */
@Injectable({ providedIn: 'root' })
export class ApiReportes {
  private readonly http = inject(HttpClient);
  private readonly base = `${urlApi()}/api/inspecciones/reportes`;

  mios(): Promise<Reporte[]> {
    return firstValueFrom(this.http.get<Reporte[]>(`${this.base}/mios`).pipe(timeout(15_000)));
  }

  /** Corrige un reporte que quedó «Por corregir». Reemplaza tipo y ubicación (ya aproximada); la foto no cambia. */
  async corregir(id: string, cuerpo: { tipo_criadero: TipoCriadero; ubicacion: Posicion; canton?: Canton; publicar_foto?: boolean; ubicacion_aproximada?: boolean }): Promise<Reporte> {
    return firstValueFrom(this.http.put<Reporte>(`${this.base}/${id}`, cuerpo).pipe(timeout(15_000)));
  }

  async borrar(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.base}/${id}`).pipe(timeout(15_000)));
  }

  async borrarTodos(): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.base}/mios`).pipe(timeout(30_000)));
  }
}
