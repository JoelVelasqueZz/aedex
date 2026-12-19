import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom } from 'rxjs';
import { urlApi } from './api';

export const ROLES_CAMPO = ['TECNICO', 'SUPERVISOR', 'ADMIN'];
export const ROL_CIUDADANO = 'CIUDADANO';
const CLAVE = 'token';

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

@Injectable({ providedIn: 'root' })
export class Sesion {
  private readonly http = inject(HttpClient);
  private readonly actual = signal<Usuario | null>(null);
  readonly usuario = this.actual.asReadonly();
  token: string | null = null;

  async cargar(): Promise<void> {
    this.usar((await Preferences.get({ key: CLAVE })).value);
  }

  async entrar(email: string, password: string): Promise<void> {
    const r = await firstValueFrom(
      this.http.post<{ accessToken: string }>(`${urlApi('auth')}/api/auth/login`, { email, password }),
    );
    await Preferences.set({ key: CLAVE, value: r.accessToken });
    this.usar(r.accessToken);
  }

  /** Alta pública. El rol no se envía: el servidor pone CIUDADANO. */
  async registrar(nombre: string, email: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post(`${urlApi('auth')}/api/auth/register`, { nombre, email, password }));
  }

  /** Cierra la sesión. La cola de inspecciones pendientes no se toca. */
  async salir(): Promise<void> {
    this.usar(null);
    await Preferences.remove({ key: CLAVE });
  }

  usar(token: string | null): void {
    const usuario = token ? decodificarToken(token) : null;
    this.token = usuario ? token : null;
    this.actual.set(usuario);
  }

  vencida(): boolean {
    const u = this.actual();
    return !!u && u.exp * 1000 <= Date.now();
  }
}
