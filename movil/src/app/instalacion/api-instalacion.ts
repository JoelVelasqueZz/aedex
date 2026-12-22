import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { DatosInstalacion } from '../cola/cola';
import { urlApi } from '../core/api';
import { ObjetoCampo, Trampas } from '../core/trampas';
import { LimitePrecision } from './precision';

export interface Verificacion {
  valida: boolean;
  objeto: ObjetoCampo | null;
}

/** Lo que tag-service sabe de una etiqueta y los dos movimientos que fijan su ubicación. */
@Injectable({ providedIn: 'root' })
export class ApiInstalacion {
  private readonly http = inject(HttpClient);
  private readonly limite = inject(LimitePrecision);
  private readonly trampas = inject(Trampas);

  /** La firma va en el cuerpo, no en la URL. */
  async verificar(objetoId: string, firma: string): Promise<Verificacion> {
    const r = await firstValueFrom(
      this.http
        .post<Verificacion & { precision_max_m?: unknown }>(`${urlApi()}/api/etiquetas/verificar`, { objeto_id: objetoId, firma })
        .pipe(timeout(8000)),
    );
    await this.limite.recordar(r.precision_max_m);
    return r;
  }

  instalar(datos: DatosInstalacion): Promise<ObjetoCampo> {
    return this.mover('instalacion', datos);
  }

  reubicar(datos: DatosInstalacion): Promise<ObjetoCampo> {
    return this.mover('reubicacion', datos);
  }

  /** 201 (nuevo) y 200 (ese envío ya estaba) son ambos éxito. */
  private async mover(accion: 'instalacion' | 'reubicacion', { objeto_id, ...cuerpo }: DatosInstalacion): Promise<ObjetoCampo> {
    try {
      const objeto = await firstValueFrom(
        this.http.post<ObjetoCampo>(`${urlApi()}/api/objetos/${objeto_id}/${accion}`, cuerpo).pipe(timeout(30_000)),
      );
      // Así se puede inspeccionar enseguida, aunque se pierda la señal
      await this.trampas.recordar(objeto);
      return objeto;
    } catch (e) {
      if (e instanceof HttpErrorResponse) await this.limite.recordar(e.error?.precision_max_m);
      throw e;
    }
  }
}
