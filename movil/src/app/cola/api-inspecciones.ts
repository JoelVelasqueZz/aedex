import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';
import { Pendiente, esReporte, fotosDe } from './cola';

@Injectable({ providedIn: 'root' })
export class ApiInspecciones {
  private readonly http = inject(HttpClient);

  /** 201 (nueva) y 200 (ya estaba) son ambos éxito. */
  async enviar(p: Pendiente): Promise<void> {
    const cuerpo = new FormData();
    cuerpo.append('datos', JSON.stringify(p.datos));
    const reporte = esReporte(p.datos);
    for (const [i, foto] of fotosDe(p).entries()) {
      const extension = foto.tipo.split('/')[1];
      cuerpo.append(reporte ? 'foto' : 'fotos', new Blob([foto.bytes], { type: foto.tipo }), `foto${i + 1}.${extension}`);
    }
    await firstValueFrom(this.http.post(`${urlApi('inspeccion')}/api/inspecciones${reporte ? '/reportes' : ''}`, cuerpo).pipe(timeout(30_000)));
  }
}
