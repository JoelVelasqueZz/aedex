import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';
import { Pendiente } from './cola';

@Injectable({ providedIn: 'root' })
export class ApiInspecciones {
  private readonly http = inject(HttpClient);

  /** 201 (nueva) y 200 (ya estaba) son ambos éxito. */
  async enviar(p: Pendiente): Promise<void> {
    const cuerpo = new FormData();
    cuerpo.append('datos', JSON.stringify(p.datos));
    if (p.foto) {
      const extension = p.foto.tipo.split('/')[1];
      cuerpo.append('foto', new Blob([p.foto.bytes], { type: p.foto.tipo }), `foto.${extension}`);
    }
    await firstValueFrom(this.http.post(`${urlApi('inspeccion')}/api/inspecciones`, cuerpo).pipe(timeout(30_000)));
  }
}
