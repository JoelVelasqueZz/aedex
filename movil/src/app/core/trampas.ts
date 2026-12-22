import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from './api';
import { Demo } from './demo/demo';
import { Frescura } from './frescura';

export interface Trampa {
  objeto_id: string;
  nombre?: string;
  tipo: string;
  estado: string;
  zona_id: string;
  ubicacion: { type: 'Point'; coordinates: [number, number] };
}

export const nombreTrampa = (t: Pick<Trampa, 'objeto_id' | 'nombre'>) => t.nombre || `Trampa ${t.objeto_id.slice(0, 8)}`;


/** Ruta del día. La última descarga se guarda para poder trabajar sin señal. */
@Injectable({ providedIn: 'root' })
export class Trampas {
  private readonly http = inject(HttpClient);
  private readonly demo = inject(Demo);
  private readonly frescura = inject(Frescura);
  private clave = () => (this.demo.datos() ? 'ruta-demo' : 'ruta');

  async cargar(): Promise<{ lista: Trampa[]; sinConexion: boolean }> {
    try {
      const lista = await firstValueFrom(
        this.http.get<Trampa[]>(`${urlApi()}/api/trampas`).pipe(timeout(8000)),
      );
      await Preferences.set({ key: this.clave(), value: JSON.stringify(lista) });
      void this.frescura.marcar();
      return { lista, sinConexion: false };
    } catch (e) {
      // Un rechazo del servidor (401, 403...) no se disimula con la copia guardada
      if (e instanceof HttpErrorResponse && e.status >= 400 && e.status < 500) throw e;
      return { lista: await this.guardadas(), sinConexion: true };
    }
  }

  async guardadas(): Promise<Trampa[]> {
    return JSON.parse((await Preferences.get({ key: this.clave() })).value ?? '[]');
  }

  /** Todas las que el teléfono ha guardado, reales y de demostración, para poner nombre a lo del servidor. */
  async conocidas(): Promise<Trampa[]> {
    const listas = await Promise.all(['ruta', 'ruta-demo'].map((key) => Preferences.get({ key })));
    return listas.flatMap(({ value }) => JSON.parse(value ?? '[]') as Trampa[]);
  }

  async buscar(objetoId: string): Promise<Trampa | undefined> {
    return (await this.guardadas()).find((t) => t.objeto_id === objetoId.toLowerCase());
  }
}
