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
  /** Parroquia oficial donde está; la calcula inspection-service. Falta en rutas guardadas antes y en las recién instaladas. */
  parroquia_id?: string;
  urbana_id?: string;
}

/** Lo que tag-service devuelve de un objeto de campo; sin instalar no tiene zona ni ubicación. */
export interface ObjetoCampo {
  id: string;
  nombre: string | null;
  tipo: string;
  estado: string;
  zona_id: string | null;
  ubicacion: { type: string; coordinates: number[] } | null;
}

const NUEVA = 'Ovitrampa nueva';
/** El código OV-000x lo pone el servidor; hasta conocerlo, nunca se muestra el identificador interno. */
export const nombreTrampa = (t: Pick<Trampa, 'objeto_id' | 'nombre'>) => t.nombre || NUEVA;

/** ¿Se guardó sin saber su código? Las versiones anteriores escribían «Trampa» y parte del identificador. */
const SIN_CODIGO = /(?:Trampa [0-9a-f]{8}|Ovitrampa nueva)$/i;
export const sinCodigo = (nombre: string): boolean => SIN_CODIGO.test(nombre);

/** Cómo se lee un nombre guardado en la cola: con su código si ya se conoce. Lo guardado no se toca. */
export const nombreGuardado = (nombre: string, codigo?: string): string =>
  nombre.replace(SIN_CODIGO, (_, sitio: number) => codigo ?? (sitio ? NUEVA.toLowerCase() : NUEVA));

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

  /** Añade o actualiza una trampa en la ruta guardada, sin esperar a la próxima descarga. */
  async recordar(o: ObjetoCampo): Promise<void> {
    if (o.estado !== 'ACTIVO' || !o.ubicacion || !o.zona_id) return;
    const id = o.id.toLowerCase();
    const [lng, lat] = o.ubicacion.coordinates;
    const nueva: Trampa = {
      objeto_id: id, tipo: o.tipo, estado: o.estado, zona_id: o.zona_id, ubicacion: { type: 'Point', coordinates: [lng, lat] },
      ...(o.nombre && { nombre: o.nombre }),
    };
    const lista: Trampa[] = JSON.parse((await Preferences.get({ key: 'ruta' })).value ?? '[]');
    await Preferences.set({ key: 'ruta', value: JSON.stringify([...lista.filter((t) => t.objeto_id !== id), nueva]) });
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
