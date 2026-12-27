import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from '../../core/config';

export type Rol = 'TECNICO' | 'SUPERVISOR' | 'ADMIN' | 'CIUDADANO';

export interface Usuario {
  id: number;
  nombre: string;
  email: string;
  rol: Rol;
  activo: boolean;
  creado_en: string;
  /** Solo en las cuentas sin contraseña: entran únicamente con Google. */
  solo_google?: true;
}

export interface FiltrosUsuarios {
  q: string;
  /** Vacío: todo el personal. La ciudadanía hay que pedirla. */
  rol: Rol | '';
  activo: '' | 'true' | 'false';
}

/** Lo único que auth-service da a supervisión: ni correos ni estado. */
export interface Persona {
  id: number;
  nombre: string;
}

export type Cambio = { activo: boolean } | { rol: Rol };

/** `false`: Redis no respondió y el token ya emitido vale hasta que venza. Falta si no había que cortar. */
export type UsuarioCambiado = Usuario & { sesion_cortada?: boolean };

/** Usuarios de auth-service. Solo `nombres` está abierto a supervisión, y no lleva correos. */
@Injectable({ providedIn: 'root' })
export class UsuariosApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(Config).api('/api/auth/users');

  listar({ q, rol, activo }: FiltrosUsuarios, pagina: number, tamano: number) {
    let params = new HttpParams().set('pagina', pagina).set('tamano', tamano);
    if (q) params = params.set('q', q);
    if (rol) params = params.set('rol', rol);
    if (activo) params = params.set('activo', activo);
    return firstValueFrom(this.http.get<{ items: Usuario[]; total: number }>(this.url, { params }));
  }

  crear(datos: { nombre: string; email: string; password: string; rol: string }) {
    return firstValueFrom(this.http.post(this.url, datos));
  }

  cambiar(id: number, cambio: Cambio) {
    return firstValueFrom(this.http.patch<UsuarioCambiado>(`${this.url}/${id}`, cambio));
  }

  /** Como mucho 100 ids, el tope del servidor. */
  nombres(ids: number[]) {
    return firstValueFrom(this.http.get<Persona[]>(`${this.url}/nombres?ids=${ids.slice(0, 100).join(',')}`));
  }

  /** Los técnicos activos, por nombre: a quiénes se les pueden asignar parroquias. */
  tecnicos() {
    return firstValueFrom(this.http.get<Persona[]>(`${this.url}/nombres?rol=TECNICO`));
  }
}
