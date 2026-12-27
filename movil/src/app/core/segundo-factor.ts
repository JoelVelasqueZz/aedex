import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from './api';
import type { Confirmacion } from './cuenta';
import { mensajeError } from './mensajes';

/** Lo que el primer paso del ingreso responde (409) cuando falta el segundo. */
export interface Reto {
  tipo: 'SEGUNDO_FACTOR' | 'ALTA_SEGUNDO_FACTOR';
  /** Ticket de pocos minutos y un solo uso: no es un token ni abre ninguna otra cosa. */
  pendiente: string;
}

export function retoDe(e: unknown): Reto | null {
  if (!(e instanceof HttpErrorResponse) || e.status !== 409) return null;
  const tipo = e.error?.codigo;
  return tipo === 'SEGUNDO_FACTOR' || tipo === 'ALTA_SEGUNDO_FACTOR' ? { tipo, pendiente: e.error.pendiente } : null;
}

/** El código de la app o uno de recuperación, solo uno. */
export type Prueba = { codigo: string } | { recuperacion: string };

const cuerpoDe = (c: Confirmacion) => (typeof c === 'string' ? { password: c } : c);

/** El token de Google no sirve (otra cuenta, vencido o usado): hay que elegir la cuenta de nuevo. */
export const googleRechazado = (e: unknown): boolean =>
  e instanceof HttpErrorResponse && ['OTRA_CUENTA_GOOGLE', 'GOOGLE_NO_VALIDO'].includes(e.error?.codigo);

export interface Alta {
  secreto: string;
  uri: string;
}

export interface Estado {
  disponible: boolean;
  activo: boolean;
  desde?: string;
  codigosRestantes?: number;
  obligatorio: boolean;
}

/** Un código pegado puede traer espacios. */
export const sinEspacios = (texto: string) => texto.replace(/\s/g, '');

export function mensajeSegundoFactor(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    // El servidor ya explica el motivo y cuánto hay que esperar
    const detalle = e.error?.detail;
    if (((e.status > 0 && e.status < 500) || e.status === 503) && typeof detalle === 'string' && detalle) return `${detalle.replace(/\.$/, '')}.`;
    if (e.status === 429) return 'Demasiados intentos. Espera un minuto y vuelve a probar.';
  }
  return mensajeError(e);
}

@Injectable({ providedIn: 'root' })
export class ApiSegundoFactor {
  private readonly http = inject(HttpClient);

  /** Activación obligatoria durante el ingreso: todavía no hay sesión, solo el ticket. */
  altaConTicket(pendiente: string) {
    return this.enviar<Alta>('/segundo-factor/alta', { pendiente });
  }

  confirmarConTicket(pendiente: string, codigo: string) {
    return this.enviar<{ accessToken: string; codigosRecuperacion: string[] }>('/segundo-factor/alta/confirmar', { pendiente, codigo });
  }

  estado() {
    return firstValueFrom(this.http.get<Estado>(this.url('/me/segundo-factor')).pipe(timeout(10_000)));
  }

  /** Con la contraseña o, en una cuenta que no tiene, con el token recién dado por Google. Igual en las otras dos. */
  alta(quien: Confirmacion) {
    return this.enviar<Alta>('/me/segundo-factor/alta', cuerpoDe(quien));
  }

  confirmar(codigo: string) {
    return this.enviar<{ codigosRecuperacion: string[] }>('/me/segundo-factor/confirmar', { codigo });
  }

  desactivar(quien: Confirmacion, prueba: Prueba) {
    return this.enviar<{ activo: boolean; sesionCerrada: boolean }>('/me/segundo-factor/desactivar', { ...cuerpoDe(quien), ...prueba });
  }

  regenerar(quien: Confirmacion, codigo: string) {
    return this.enviar<{ codigosRecuperacion: string[] }>('/me/segundo-factor/codigos', { ...cuerpoDe(quien), codigo });
  }

  private url(ruta: string): string {
    return `${urlApi()}/api/auth${ruta}`;
  }

  private enviar<T>(ruta: string, cuerpo: object): Promise<T> {
    return firstValueFrom(this.http.post<T>(this.url(ruta), cuerpo).pipe(timeout(15_000)));
  }
}
