import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Config } from './config';

export const ROLES_PANEL = ['SUPERVISOR', 'ADMIN'];
/** Con cuánta antelación se avisa de que la sesión vence. */
export const AVISO_MS = 2 * 60_000;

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
  private temporizadores: ReturnType<typeof setTimeout>[] = [];

  readonly usuario = this.actual.asReadonly();
  readonly porVencer = this.aviso.asReadonly();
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
    const usuario = token ? decodificarToken(token) : null;
    this.token = usuario ? token : null;
    this.actual.set(usuario);
    if (!usuario) return;
    const falta = usuario.exp * 1000 - Date.now();
    this.temporizadores = [
      setTimeout(() => this.aviso.set(true), Math.max(0, falta - AVISO_MS)),
      setTimeout(() => this.expirar(), Math.max(0, falta)),
    ];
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
