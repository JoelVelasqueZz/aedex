import { Injectable } from '@angular/core';
import { IDBPDatabase, openDB } from 'idb';
import { Gps } from '../inspeccion/formulario';

/** Lo que espera inspection-service en el campo `datos`. */
export interface DatosInspeccion {
  id: string;
  objeto_id: string;
  firma?: string;
  canal: 'NFC' | 'QR' | 'MANUAL';
  timestamp: string;
  gps: Gps;
  formulario: { estado: 'CON_AGUA' | 'SECA'; huevos: number; observaciones?: string };
  capturada_offline: boolean;
}

export interface Pendiente {
  id: string;
  /** Quién la capturó: solo se envía con su sesión. */
  usuario: string;
  nombre: string;
  creado: number;
  datos: DatosInspeccion;
  /** Bytes y no Blob: se guardan igual en todos los WebView. */
  foto?: { bytes: ArrayBuffer; tipo: string };
  estado: 'pendiente' | 'rechazada';
  motivo?: string;
  intentos: number;
}

const ALMACEN = 'pendientes';

/** Inspecciones capturadas y aún no aceptadas por el servidor (IndexedDB). */
@Injectable({ providedIn: 'root' })
export class ColaInspecciones {
  private conexion?: Promise<IDBPDatabase>;

  private bd(): Promise<IDBPDatabase> {
    return (this.conexion ??= openDB('vectortrack', 1, {
      upgrade: (db) => void db.createObjectStore(ALMACEN, { keyPath: 'id' }),
    }));
  }

  async agregar(p: Omit<Pendiente, 'estado' | 'intentos'>): Promise<void> {
    await this.guardar({ ...p, estado: 'pendiente', intentos: 0 });
  }

  async guardar(p: Pendiente): Promise<void> {
    await (await this.bd()).put(ALMACEN, p);
  }

  async buscar(id: string): Promise<Pendiente | undefined> {
    return (await this.bd()).get(ALMACEN, id);
  }

  async listar(): Promise<Pendiente[]> {
    const todas: Pendiente[] = await (await this.bd()).getAll(ALMACEN);
    return todas.sort((a, b) => a.creado - b.creado);
  }

  async quitar(id: string): Promise<void> {
    await (await this.bd()).delete(ALMACEN, id);
  }
}
