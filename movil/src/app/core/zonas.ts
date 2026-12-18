import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from './api';
import { Demo } from './demo/demo';

/** id de zona → nombre. */
export type NombresZona = Record<string, string>;

export const nombreZona = (nombres: NombresZona, id: string): string => nombres[id] || 'Zona sin nombre';


/** Nombres de zona de tag-service. Son un adorno: si fallan no se interrumpe la ruta. */
@Injectable({ providedIn: 'root' })
export class Zonas {
  private readonly http = inject(HttpClient);
  private readonly demo = inject(Demo);

  async cargar(): Promise<NombresZona> {
    const clave = this.demo.datos() ? 'zonas-demo' : 'zonas';
    try {
      const zonas = await firstValueFrom(
        this.http.get<{ id: string; nombre: string }[]>(`${urlApi('tag')}/api/zonas`).pipe(timeout(8000)),
      );
      const nombres = Object.fromEntries(zonas.map((z) => [z.id, z.nombre]));
      await Preferences.set({ key: clave, value: JSON.stringify(nombres) });
      return nombres;
    } catch {
      return JSON.parse((await Preferences.get({ key: clave })).value ?? '{}');
    }
  }
}
