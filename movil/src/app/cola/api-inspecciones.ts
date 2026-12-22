import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';
import { ApiInstalacion } from '../instalacion/api-instalacion';
import { Pendiente, esInstalacion, esReporte, fotosDe } from './cola';

@Injectable({ providedIn: 'root' })
export class ApiInspecciones {
  private readonly http = inject(HttpClient);
  private readonly instalaciones = inject(ApiInstalacion);

  /** 201 (nueva) y 200 (ya estaba) son ambos éxito. */
  async enviar(p: Pendiente): Promise<void> {
    if (esInstalacion(p.datos)) {
      await this.instalaciones.instalar(p.datos);
      return;
    }
    const cuerpo = new FormData();
    cuerpo.append('datos', JSON.stringify(p.datos));
    const reporte = esReporte(p.datos);
    for (const [i, foto] of fotosDe(p).entries()) {
      const extension = foto.tipo.split('/')[1];
      cuerpo.append(reporte ? 'foto' : 'fotos', new Blob([foto.bytes], { type: foto.tipo }), `foto${i + 1}.${extension}`);
    }
    await firstValueFrom(this.http.post(`${urlApi()}/api/inspecciones${reporte ? '/reportes' : ''}`, cuerpo).pipe(timeout(30_000)));
  }
}
