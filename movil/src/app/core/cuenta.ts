import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import { ApiReportes } from '../ciudadano/api-reportes';
import { Recordatorio } from '../ciudadano/recordatorio';
import { ColaInspecciones } from '../cola/cola';
import { urlApi } from './api';
import { CantonServicio } from './canton';
import { mensajeError } from './mensajes';
import { Sesion } from './sesion';

/** Texto para un fallo de las operaciones de cuenta. Un 403 aquí es «contraseña incorrecta», no falta de permiso. */
export function errorCuenta(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 403) return 'La contraseña no es correcta.';
    if (e.status === 429) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
    if (e.status === 400) return 'Revisa los datos: la contraseña nueva debe tener al menos 8 caracteres y ser distinta de la actual.';
  }
  return mensajeError(e);
}

/** Nombre, contraseña y borrado de la cuenta propia (auth-service). */
@Injectable({ providedIn: 'root' })
export class ApiCuenta {
  private readonly http = inject(HttpClient);
  private readonly reportes = inject(ApiReportes);
  private readonly sesion = inject(Sesion);
  private readonly cola = inject(ColaInspecciones);
  private readonly recordatorio = inject(Recordatorio);
  private readonly cantones = inject(CantonServicio);
  private readonly base = () => `${urlApi()}/api/auth/me`;

  async renombrar(nombre: string): Promise<void> {
    await firstValueFrom(this.http.put(this.base(), { nombre }).pipe(timeout(10_000)));
  }

  async cambiarPassword(passwordActual: string, passwordNueva: string): Promise<void> {
    await firstValueFrom(this.http.put(`${this.base()}/password`, { passwordActual, passwordNueva }).pipe(timeout(10_000)));
  }

  verificar(password: string): Promise<unknown> {
    return firstValueFrom(this.http.post(`${this.base()}/verificar`, { password }).pipe(timeout(10_000)));
  }

  private borrarCuentaRemota(password: string): Promise<unknown> {
    return firstValueFrom(this.http.request('DELETE', this.base(), { body: { password } }).pipe(timeout(15_000)));
  }

  /**
   * Borra la cuenta de ciudadanía: comprueba la contraseña, borra los reportes (con sus fotos) y por
   * último la cuenta. Si falla a medias se puede repetir: borrar reportes ya borrados no da error y
   * borrar una cuenta que ya no existe responde igual. Al terminar quita lo de esta persona en el teléfono.
   */
  async eliminarTodo(password: string): Promise<void> {
    await this.verificar(password);
    await this.reportes.borrarTodos();
    await this.borrarCuentaRemota(password);
    await this.limpiarLocal();
  }

  /** Lo que esta persona dejó en el teléfono: su cola, sus borradores, su cantón y su recordatorio. */
  private async limpiarLocal(): Promise<void> {
    const id = this.sesion.usuario()?.id;
    if (id) {
      for (const p of await this.cola.listar()) if (p.usuario === id) await this.cola.quitar(p.id);
      for (const b of await this.cola.borradores(id)) await this.cola.quitarBorrador(id, b.objetoId);
      await this.cola.quitarEnviadas(id);
    }
    await this.recordatorio.desactivar();
    await this.cantones.elegir(null);
    await Preferences.remove({ key: 'patio' });
    await Preferences.remove({ key: 'ultima-ubicacion' });
    await Preferences.remove({ key: 'insignias-visibles' });
    await this.sesion.salir();
  }
}
