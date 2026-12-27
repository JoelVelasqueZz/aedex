import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from '../../core/config';

export type Estado = 'SIN_INSTALAR' | 'ACTIVO' | 'INACTIVO' | 'RETIRADO';

export interface Punto {
  type: 'Point';
  /** [longitud, latitud] */
  coordinates: [number, number];
}

export interface Ovitrampa {
  id: string;
  nombre: string;
  estado: Estado;
  /** Sin zona ni ubicación hasta que se instala. */
  zona_id: string | null;
  ubicacion: Punto | null;
  /** Falta en las que se registraron con coordenadas. */
  instalado_en: string | null;
  /** Cuándo se registró: la fecha que se muestra si no se instaló con la app. */
  creado_en?: string;
  lote_qr_id: string | null;
}

export interface Lote {
  id: string;
  cantidad: number;
  nota: string | null;
  creado_en: string;
  sin_instalar: number;
}

export interface Movimiento {
  id: string;
  tipo: 'INSTALACION' | 'REUBICACION' | 'RETIRO';
  ubicacion_anterior: Punto | null;
  zona_anterior: string | null;
  ubicacion: Punto | null;
  zona_id: string | null;
  precision_m: number | null;
  usuario_id: number;
  capturado_en: string;
  registrado_en: string;
  capturado_offline: boolean;
}

/** Quién la instaló escaneando su QR. Las registradas con coordenadas no están. */
export interface Instalacion {
  objeto_id: string;
  usuario_id: number;
  instalado_en: string;
  zona_id: string;
  ubicacion: Punto;
}

export interface Zona {
  id: string;
  nombre: string;
  parroquia?: string;
}

/** Ovitrampas de tag-service. Los PDF piden el token, así que se descargan aquí y no con un enlace. */
@Injectable({ providedIn: 'root' })
export class OvitrampasApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);

  private url = (ruta: string) => this.config.api(`/api/${ruta}`);
  private pedir = <T>(ruta: string) => firstValueFrom(this.http.get<T>(this.url(ruta)));
  private pdf = (ruta: string) => firstValueFrom(this.http.get(this.url(ruta), { responseType: 'blob' }));

  listar = () => this.pedir<Ovitrampa[]>('objetos?tipo=OVITRAMPA');
  lotes = () => this.pedir<Lote[]>('objetos/lotes');
  instalaciones = () => this.pedir<Instalacion[]>('objetos/instalaciones');
  zonas = () => this.pedir<Zona[]>('zonas');
  movimientos = (id: string) => this.pedir<Movimiento[]>(`objetos/${id}/movimientos`);
  pdfLote = (id: string) => this.pdf(`objetos/lotes/${id}/qr.pdf`);
  pdfTrampa = (id: string) => this.pdf(`objetos/${id}/qr.pdf`);

  crearLote(lote: { id: string; cantidad: number; nota?: string }) {
    return firstValueFrom(this.http.post<Lote & { trampas: { id: string; nombre: string }[] }>(this.url('objetos/lotes'), lote));
  }

  retirar(id: string) {
    return firstValueFrom(this.http.patch<Ovitrampa>(this.url(`objetos/${id}`), { estado: 'RETIRADO' }));
  }
}
