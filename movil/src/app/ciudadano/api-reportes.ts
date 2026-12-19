import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';
import { Reporte } from './reporte';

/** Consulta y borrado de los reportes propios. El envío pasa por la cola. */
@Injectable({ providedIn: 'root' })
export class ApiReportes {
  private readonly http = inject(HttpClient);
  private readonly base = `${urlApi('inspeccion')}/api/inspecciones/reportes`;

  mios(): Promise<Reporte[]> {
    return firstValueFrom(this.http.get<Reporte[]>(`${this.base}/mios`).pipe(timeout(15_000)));
  }

  async borrar(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.base}/${id}`).pipe(timeout(15_000)));
  }

  async borrarTodos(): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.base}/mios`).pipe(timeout(30_000)));
  }
}
