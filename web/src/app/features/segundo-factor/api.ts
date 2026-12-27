import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from '../../core/config';

/** Lo que el primer paso del ingreso responde (409) cuando falta el segundo. */
export interface Reto {
  tipo: 'SEGUNDO_FACTOR' | 'ALTA_SEGUNDO_FACTOR';
  /** Ticket de pocos minutos y un solo uso: no es un token ni abre ninguna otra cosa. */
  pendiente: string;
}

export function retoDe(e: unknown): Reto | null {
  const { status, error } = e as HttpErrorResponse;
  const tipo = error?.codigo;
  return status === 409 && (tipo === 'SEGUNDO_FACTOR' || tipo === 'ALTA_SEGUNDO_FACTOR') ? { tipo, pendiente: error.pendiente } : null;
}

/** El código de la app o uno de recuperación, solo uno. */
export type Prueba = { codigo: string } | { recuperacion: string };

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
  const { status, error } = e as HttpErrorResponse;
  // El servidor ya explica el motivo y cuánto hay que esperar
  if ((status > 0 && status < 500) || status === 503) {
    if (typeof error?.detail === 'string' && error.detail) return `${error.detail.replace(/\.$/, '')}.`;
  }
  if (status === 429) return 'Demasiados intentos. Espera un minuto y vuelve a probar.';
  return 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.';
}

/** Con qué se confirma: la contraseña o, si la cuenta no tiene, un token recién dado por Google. */
export type Confirmacion = { password: string } | { googleToken: string };

/** El token de Google no sirve (otra cuenta, vencido o usado): hay que elegir la cuenta de nuevo. */
export const googleRechazado = (e: unknown): boolean =>
  e instanceof HttpErrorResponse && ['OTRA_CUENTA_GOOGLE', 'GOOGLE_NO_VALIDO'].includes(e.error?.codigo);

@Injectable({ providedIn: 'root' })
export class SegundoFactorApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);

  /** Activación obligatoria durante el ingreso: todavía no hay sesión, solo el ticket. */
  altaConTicket(pendiente: string) {
    return this.enviar<Alta>('/segundo-factor/alta', { pendiente });
  }

  confirmarConTicket(pendiente: string, codigo: string) {
    return this.enviar<{ accessToken: string; codigosRecuperacion: string[] }>('/segundo-factor/alta/confirmar', { pendiente, codigo });
  }

  estado() {
    return firstValueFrom(this.http.get<Estado>(this.url('/me/segundo-factor')));
  }

  /** ¿La cuenta entra solo con Google? */
  async sinPassword(): Promise<boolean> {
    return (await firstValueFrom(this.http.get<{ tienePassword?: boolean }>(this.url('/me')))).tienePassword === false;
  }

  alta(quien: Confirmacion) {
    return this.enviar<Alta>('/me/segundo-factor/alta', quien);
  }

  confirmar(codigo: string) {
    return this.enviar<{ codigosRecuperacion: string[] }>('/me/segundo-factor/confirmar', { codigo });
  }

  desactivar(quien: Confirmacion, prueba: Prueba) {
    return this.enviar<{ activo: boolean; sesionCerrada: boolean }>('/me/segundo-factor/desactivar', { ...quien, ...prueba });
  }

  regenerar(quien: Confirmacion, codigo: string) {
    return this.enviar<{ codigosRecuperacion: string[] }>('/me/segundo-factor/codigos', { ...quien, codigo });
  }

  deUsuario(id: number) {
    return firstValueFrom(this.http.get<{ activo: boolean; desde?: string }>(this.url(`/users/${id}/segundo-factor`)));
  }

  restablecer(id: number) {
    return firstValueFrom(this.http.delete<{ activo: boolean; sesion_cortada: boolean }>(this.url(`/users/${id}/segundo-factor`)));
  }

  private url(ruta: string): string {
    return this.config.api(`/api/auth${ruta}`);
  }

  private enviar<T>(ruta: string, cuerpo: object): Promise<T> {
    return firstValueFrom(this.http.post<T>(this.url(ruta), cuerpo));
  }
}
