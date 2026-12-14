import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from './config';
import type { SeveridadAlerta } from './preferencias';

export interface Alerta {
  severidad: SeveridadAlerta;
  ocurrida_en: string;
}

@Injectable({ providedIn: 'root' })
export class AlertasApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);

  /** De la más nueva a la más antigua. */
  listar(severidad: SeveridadAlerta, tamano: number) {
    const ruta = `/api/notificaciones?severidad=${severidad}&tamano=${tamano}`;
    return firstValueFrom(this.http.get<{ items: Alerta[]; total: number }>(this.config.api(ruta)));
  }
}
