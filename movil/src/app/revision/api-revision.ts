import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';
import { EstadoReporte, EstadoRevision, MotivoReporte } from '../ciudadano/reporte';
import { FilaIndicador, Filtros, PaginaRevision, ReporteRevision, ResumenRevision, consulta, interpretarResumen } from './revision';

/** Bandeja de revisión y métricas: solo SUPERVISOR y ADMIN (el gateway y el servicio lo vuelven a comprobar). */
@Injectable({ providedIn: 'root' })
export class ApiRevision {
  private readonly http = inject(HttpClient);
  private readonly base = () => `${urlApi()}/api/inspecciones/revision`;

  bandeja(filtros: Filtros): Promise<PaginaRevision> {
    return firstValueFrom(this.http.get<PaginaRevision>(`${this.base()}?${consulta(filtros)}`).pipe(timeout(15_000)));
  }

  async resumen(): Promise<ResumenRevision> {
    return interpretarResumen(await firstValueFrom(this.http.get<unknown>(`${this.base()}/resumen`).pipe(timeout(15_000))));
  }

  /** La foto se pide con el token (por eso no es una etiqueta img con URL). */
  foto(id: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`${this.base()}/${id}/foto`, { responseType: 'blob' }).pipe(timeout(30_000)));
  }

  /** Pide el estado que se estaba viendo: si otra persona ya lo cambió, el servidor responde 409. */
  cambiar(id: string, cuerpo: { estado_esperado: EstadoReporte; estado: EstadoRevision; motivo?: MotivoReporte; version?: string }): Promise<ReporteRevision> {
    return firstValueFrom(this.http.patch<ReporteRevision>(`${this.base()}/${id}`, cuerpo).pipe(timeout(15_000)));
  }

  async indicadores(desde: string, hasta: string): Promise<FilaIndicador[]> {
    const r = await firstValueFrom(
      this.http.get<{ filas?: FilaIndicador[] }>(`${urlApi()}/api/epi/indicadores?desde=${desde}&hasta=${hasta}`).pipe(timeout(15_000)),
    );
    return Array.isArray(r?.filas) ? r.filas : [];
  }
}
