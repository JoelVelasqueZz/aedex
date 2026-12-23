import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from './api';
import { Demo } from './demo/demo';

/** id de zona → nombre. */
export type NombresZona = Record<string, string>;

export const nombreZona = (nombres: NombresZona, id: string): string => nombres[id] || 'Zona sin nombre';

/** Sufijo de las zonas de demostración: la pantalla ya lo dice una vez. */
export const SIMULADO = /\s*\(simulad[oa]\)$/i;

/** Las de demostración llevan el sector y un número en el código: se leen mejor como lugar, igual que en el panel. */
export const nombreClaro = (nombre: string, zona: string): string => {
  const numero = /^SIM-/i.test(nombre) ? Number(nombre.split('-').at(-1)) : 0;
  return numero ? `${zona}, ovitrampa ${numero}` : nombre;
};

/** Nombres de zona de tag-service. Son un adorno: si fallan no se interrumpe la ruta. */
@Injectable({ providedIn: 'root' })
export class Zonas {
  private readonly http = inject(HttpClient);
  private readonly demo = inject(Demo);

  /** Las que el teléfono ya tiene, reales y de demostración, sin pedir nada. */
  async guardadas(): Promise<NombresZona> {
    const listas = await Promise.all(['zonas', 'zonas-demo'].map((key) => Preferences.get({ key })));
    return Object.assign({}, ...listas.map(({ value }) => JSON.parse(value ?? '{}') as NombresZona));
  }

  async cargar(): Promise<NombresZona> {
    const clave = this.demo.datos() ? 'zonas-demo' : 'zonas';
    try {
      const zonas = await firstValueFrom(
        this.http.get<{ id: string; nombre: string }[]>(`${urlApi()}/api/zonas`).pipe(timeout(8000)),
      );
      const nombres = Object.fromEntries(zonas.map((z) => [z.id, z.nombre]));
      await Preferences.set({ key: clave, value: JSON.stringify(nombres) });
      return nombres;
    } catch {
      return JSON.parse((await Preferences.get({ key: clave })).value ?? '{}');
    }
  }
}
