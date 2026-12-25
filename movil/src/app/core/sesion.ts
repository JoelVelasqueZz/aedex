import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom } from 'rxjs';
import { urlApi } from './api';
import { almacenSeguro } from './almacen-seguro';
import { GOOGLE_NATIVO } from './google';
import type { Prueba } from './segundo-factor';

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
  private readonly google = inject(GOOGLE_NATIVO);
  private readonly actual = signal<Usuario | null>(null);
  readonly usuario = this.actual.asReadonly();
  token: string | null = null;
  /** La sesión terminó sola (token vencido o rechazado): el login lo explica. */
  readonly expirada = signal(false);
  /** Terminó porque administración desactivó la cuenta o le cambió el rol. */
  readonly cambiada = signal(false);

  /**
   * Lee el token del almacén seguro. Las versiones anteriores lo guardaban en Preferences (sin
   * cifrar): si está ahí, se pasa al almacén seguro y se borra. Si el almacén falla, no se usa
   * el antiguo y se pide entrar de nuevo; la cola de inspecciones no se toca.
   */
  async cargar(): Promise<void> {
    let token = await almacenSeguro.leer(CLAVE);
    const antiguo = (await Preferences.get({ key: CLAVE })).value;
    if (antiguo) {
      if (!token) {
        try {
          await almacenSeguro.guardar(CLAVE, antiguo);
          token = antiguo;
        } catch {
          // Keystore no disponible: se descarta el token sin cifrar y se pide entrar otra vez
        }
      }
      await Preferences.remove({ key: CLAVE });
    }
    this.usar(token);
  }

  async entrar(email: string, password: string): Promise<void> {
    await this.aceptar('/api/auth/login', { email, password });
  }

  /**
   * Con el token de Google, que comprueba el servidor. `crear` solo después de que la persona acepte crear su cuenta
   * (siempre de ciudadanía); `password` solo la primera vez, para unir Google a una cuenta que ya existe.
   */
  async entrarConGoogle(googleToken: string, extra: { crear?: boolean; password?: string } = {}): Promise<void> {
    await this.aceptar('/api/auth/google', { googleToken, crear: false, ...extra });
  }

  /** Segundo paso del ingreso: el ticket que dio el primero, más un código. */
  async verificar(pendiente: string, prueba: Prueba): Promise<void> {
    await this.aceptar('/api/auth/segundo-factor', { pendiente, ...prueba });
  }

  private async aceptar(ruta: string, cuerpo: object): Promise<void> {
    const r = await firstValueFrom(this.http.post<{ accessToken: string }>(`${urlApi()}${ruta}`, cuerpo));
    await this.iniciar(r.accessToken);
  }

  /** Empieza la sesión con un token recién dado por el servidor. */
  async iniciar(token: string): Promise<void> {
    // Si el almacén seguro falla, la sesión dura mientras la app esté abierta
    await almacenSeguro.guardar(CLAVE, token).catch(() => undefined);
    this.expirada.set(false);
    this.cambiada.set(false);
    this.usar(token);
  }

  /** Alta pública. El rol no se envía: el servidor pone CIUDADANO. */
  async registrar(nombre: string, email: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post(`${urlApi()}/api/auth/register`, { nombre, email, password }));
  }

  /** Cierra la sesión. La cola de inspecciones pendientes no se toca. */
  async salir(): Promise<void> {
    this.usar(null);
    await almacenSeguro.borrar(CLAVE);
    await Preferences.remove({ key: CLAVE });
    void this.google.olvidar();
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
