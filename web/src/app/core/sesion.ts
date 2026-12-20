import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Config } from './config';

export const ROLES_PANEL = ['SUPERVISOR', 'ADMIN'];
/** Con cuánta antelación se avisa de que la sesión vence. */
export const AVISO_MS = 2 * 60_000;
/** Tiempo sin actividad tras el cual se cierra la sesión. Cambiar solo esta constante. */
export const INACTIVIDAD_MS = 15 * 60_000;
/** Con cuánta antelación se avisa del cierre por inactividad. */
export const AVISO_INACTIVIDAD_MS = 60_000;
/** Eventos del documento que cuentan como actividad. */
export const EVENTOS_ACTIVIDAD = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

export interface Usuario {
  id: string;
  email: string;
  rol: string;
  /** Vencimiento en segundos desde 1970. */
  exp: number;
}

/** Lee los claims sin comprobar la firma: eso lo hacen los servicios. */
export function decodificarToken(token: string): Usuario | null {
  try {
    const carga = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const c = JSON.parse(atob(carga));
    if (!c.sub || !c.rol || !c.exp) return null;
    return { id: String(c.sub), email: String(c.email ?? ''), rol: c.rol, exp: c.exp };
  } catch {
    return null;
  }
}

/**
 * El token vive solo en memoria: recargar la página pide entrar otra vez.
 * auth-service no emite refresh token, así que al vencer se vuelve al login.
 */
@Injectable({ providedIn: 'root' })
export class Sesion {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly config = inject(Config);
  private readonly actual = signal<Usuario | null>(null);
  private readonly aviso = signal(false);
  private readonly inactiva = signal(false);
  private temporizadores: ReturnType<typeof setTimeout>[] = [];
  private temporizadoresInactividad: ReturnType<typeof setTimeout>[] = [];
  private readonly alActividad = () => this.registrarActividad();

  readonly usuario = this.actual.asReadonly();
  readonly porVencer = this.aviso.asReadonly();
  /** `true` mientras se muestra el aviso de cierre por inactividad. */
  readonly porInactividad = this.inactiva.asReadonly();
  token: string | null = null;

  /** `false` si las credenciales valen pero el rol no puede usar el panel. */
  async entrar(email: string, password: string): Promise<boolean> {
    const r = await firstValueFrom(
      this.http.post<{ accessToken: string }>(this.config.api('/api/auth/login'), { email, password }),
    );
    const permitido = ROLES_PANEL.includes(decodificarToken(r.accessToken)?.rol ?? '');
    this.usar(permitido ? r.accessToken : null);
    return permitido;
  }

  usar(token: string | null): void {
    this.temporizadores.forEach(clearTimeout);
    this.temporizadores = [];
    this.aviso.set(false);
    this.detenerInactividad();
    const usuario = token ? decodificarToken(token) : null;
    this.token = usuario ? token : null;
    this.actual.set(usuario);
    if (!usuario) return;
    this.vigilarInactividad();
    const falta = usuario.exp * 1000 - Date.now();
    this.temporizadores = [
      setTimeout(() => this.aviso.set(true), Math.max(0, falta - AVISO_MS)),
      setTimeout(() => this.expirar(), Math.max(0, falta)),
    ];
  }

  /** Reinicia la cuenta de inactividad; con el aviso a la vista no cuenta: hay que elegir en el diálogo. */
  registrarActividad(): void {
    if (!this.actual() || this.inactiva()) return;
    this.programarInactividad();
  }

  /** Respuesta al diálogo: seguir conectado. */
  seguir(): void {
    if (!this.actual()) return;
    this.inactiva.set(false);
    this.programarInactividad();
  }

  private vigilarInactividad(): void {
    EVENTOS_ACTIVIDAD.forEach((e) => document.addEventListener(e, this.alActividad, { passive: true }));
    this.programarInactividad();
  }

  private programarInactividad(): void {
    this.temporizadoresInactividad.forEach(clearTimeout);
    this.temporizadoresInactividad = [
      setTimeout(() => this.inactiva.set(true), INACTIVIDAD_MS - AVISO_INACTIVIDAD_MS),
      setTimeout(() => this.expirar(), INACTIVIDAD_MS),
    ];
  }

  private detenerInactividad(): void {
    this.temporizadoresInactividad.forEach(clearTimeout);
    this.temporizadoresInactividad = [];
    this.inactiva.set(false);
    EVENTOS_ACTIVIDAD.forEach((e) => document.removeEventListener(e, this.alActividad));
  }

  vencida(): boolean {
    const u = this.actual();
    return !!u && u.exp * 1000 <= Date.now();
  }

  /** Cierra la sesión y lleva al login, que devolverá a la pantalla actual. */
  expirar(): void {
    const volver = this.router.url;
    this.usar(null);
    void this.router.navigate(['/login'], { queryParams: { volver } });
  }
}
