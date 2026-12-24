import { Injectable } from '@angular/core';
import { IDBPDatabase, openDB } from 'idb';
import { DatosReporte, TipoCriadero } from '../ciudadano/reporte';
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

/** Lo que espera tag-service al instalar o reubicar una ovitrampa; `objeto_id` va en la ruta. */
export interface DatosInstalacion {
  id: string;
  objeto_id: string;
  firma: string;
  gps: Required<Gps>;
  capturado_en: string;
  capturado_offline: boolean;
}

/** Bytes y no Blob: se guardan igual en todos los WebView. */
export interface FotoGuardada {
  bytes: ArrayBuffer;
  tipo: string;
}

export interface Pendiente {
  id: string;
  /** Quién la capturó: solo se envía con su sesión. */
  usuario: string;
  nombre: string;
  creado: number;
  datos: DatosInspeccion | DatosReporte | DatosInstalacion;
  /** Solo en el teléfono (el servidor no lo recibe): el reporte salió sin GPS. */
  ubicacionAproximada?: 'ULTIMA' | 'CANTON';
  fotos?: FotoGuardada[];
  /** Colas guardadas por versiones anteriores, con una sola foto. */
  foto?: FotoGuardada;
  estado: 'pendiente' | 'rechazada';
  motivo?: string;
  intentos: number;
  /** Solo reportes: se cambió aquí después de crearlo. Si ya había llegado, el cambio se manda aparte. */
  editado?: boolean;
  /** Solo reportes: llegó con lo anterior y el cambio ya no se admite. Reenviarlo no sirve. */
  yaLlego?: boolean;
}

export const esReporte = (d: Pendiente['datos']): d is DatosReporte => 'tipo_criadero' in d;
export const esInstalacion = (d: Pendiente['datos']): d is DatosInstalacion => 'capturado_en' in d;
export const esInspeccion = (d: Pendiente['datos']): d is DatosInspeccion => !esReporte(d) && !esInstalacion(d);

export const fotosDe = (p: Pick<Pendiente, 'fotos' | 'foto'>): FotoGuardada[] => p.fotos ?? (p.foto ? [p.foto] : []);

/** Formulario a medias. Hay uno por usuario y trampa; la ubicación no se guarda: se vuelve a medir. */
export interface BorradorGuardado {
  usuario: string;
  objetoId: string;
  nombre: string;
  actualizado: number;
  canal: DatosInspeccion['canal'];
  firma?: string;
  estado?: DatosInspeccion['formulario']['estado'];
  huevos: number | null;
  observaciones: string;
  fotos: FotoGuardada[];
  /** Solo en el borrador de un reporte ciudadano. */
  tipoCriadero?: TipoCriadero;
}

/** Constancia de lo que el servidor ya aceptó, sin las fotos ni los datos. */
export interface Enviada {
  id: string;
  usuario: string;
  nombre: string;
  enviado: number;
}

const ALMACEN = 'pendientes';
const BORRADORES = 'borradores';
const ENVIADAS = 'enviadas';
const MAXIMO_ENVIADAS = 50;

/** Borradores, inspecciones por enviar y constancia de las enviadas (IndexedDB). */
@Injectable({ providedIn: 'root' })
export class ColaInspecciones {
  private conexion?: Promise<IDBPDatabase>;

  private bd(): Promise<IDBPDatabase> {
    return (this.conexion ??= openDB('vectortrack', 2, {
      // La versión 1 solo tenía la cola: lo que haya en ella se conserva
      upgrade: (db) => {
        for (const [nombre, keyPath] of [[ALMACEN, 'id'], [BORRADORES, ['usuario', 'objetoId']], [ENVIADAS, 'id']] as const) {
          if (!db.objectStoreNames.contains(nombre)) db.createObjectStore(nombre, { keyPath: keyPath as string | string[] });
        }
      },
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

  async guardarBorrador(b: BorradorGuardado): Promise<void> {
    await (await this.bd()).put(BORRADORES, b);
  }

  async buscarBorrador(usuario: string, objetoId: string): Promise<BorradorGuardado | undefined> {
    return (await this.bd()).get(BORRADORES, [usuario, objetoId]);
  }

  async borradores(usuario: string): Promise<BorradorGuardado[]> {
    const todos: BorradorGuardado[] = await (await this.bd()).getAll(BORRADORES);
    return todos.filter((b) => b.usuario === usuario).sort((a, b) => b.actualizado - a.actualizado);
  }

  async quitarBorrador(usuario: string, objetoId: string): Promise<void> {
    await (await this.bd()).delete(BORRADORES, [usuario, objetoId]);
  }

  async registrarEnviada(e: Enviada): Promise<void> {
    const bd = await this.bd();
    await bd.put(ENVIADAS, e);
    const todas: Enviada[] = await bd.getAll(ENVIADAS);
    const sobran = todas.sort((a, b) => b.enviado - a.enviado).slice(MAXIMO_ENVIADAS);
    await Promise.all(sobran.map((s) => bd.delete(ENVIADAS, s.id)));
  }

  async enviadas(usuario: string): Promise<Enviada[]> {
    const todas: Enviada[] = await (await this.bd()).getAll(ENVIADAS);
    return todas.filter((e) => e.usuario === usuario).sort((a, b) => b.enviado - a.enviado);
  }

  /** Quita solo las constancias de una persona (al borrar su cuenta). */
  async quitarEnviadas(usuario: string): Promise<void> {
    const bd = await this.bd();
    const todas: Enviada[] = await bd.getAll(ENVIADAS);
    await Promise.all(todas.filter((e) => e.usuario === usuario).map((e) => bd.delete(ENVIADAS, e.id)));
  }

  async borrarEnviadas(): Promise<void> {
    await (await this.bd()).clear(ENVIADAS);
  }
}
