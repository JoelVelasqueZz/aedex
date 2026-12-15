import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from '../../core/config';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';

export const ROLES_ALTA = [
  { valor: 'TECNICO', nombre: 'Técnico de campo' },
  { valor: 'SUPERVISOR', nombre: 'Supervisión' },
  { valor: 'ADMIN', nombre: 'Administración' },
];

@Component({
  selector: 'app-usuarios',
  imports: [EncabezadoPagina],
  template: `
    <div class="contenido">
    <app-encabezado-pagina titulo="Usuarios" sobretitulo="Administración" />
    <p class="suave">Crea cuentas para el equipo. Todavía no existe un listado de usuarios.</p>
    <form class="panel" (submit)="crear($event, formulario, nombre.value, email.value, clave.value, rol.value)" #formulario novalidate>
      <label for="nombre">Nombre</label>
      <input #nombre id="nombre" autocomplete="off" maxlength="120" required />
      <label for="email">Correo</label>
      <input #email id="email" type="email" autocomplete="off" maxlength="160" required />
      <label for="password">Contraseña inicial (8 caracteres o más)</label>
      <input #clave id="password" type="password" autocomplete="new-password" minlength="8" maxlength="72" required />
      <label for="rol">Rol</label>
      <select #rol id="rol">
        @for (r of roles; track r.valor) {
          <option [value]="r.valor">{{ r.nombre }}</option>
        }
      </select>
      @if (error()) {
        <p class="aviso error" role="alert">{{ error() }}</p>
      }
      @if (creado()) {
        <p class="aviso ok" role="status">{{ creado() }}</p>
      }
      <button type="submit" class="principal" [disabled]="enviando()">{{ enviando() ? 'Creando…' : 'Crear usuario' }}</button>
    </form>
    </div>
  `,
  styles: `.contenido { max-width: 480px; margin: 0 auto; } .contenido > p { margin: 0 0 var(--espacio-4); } form { display: flex; flex-direction: column; gap: var(--espacio-2); } button { margin-top: var(--espacio-4); align-self: flex-start; }`,
})
export class Usuarios {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);
  protected readonly roles = ROLES_ALTA;
  protected readonly error = signal('');
  protected readonly creado = signal('');
  protected readonly enviando = signal(false);

  async crear(evento: Event, formulario: HTMLFormElement, nombre: string, email: string, password: string, rol: string) {
    evento.preventDefault();
    this.creado.set('');
    if (!nombre.trim() || !email.trim()) return this.error.set('Escribe el nombre y el correo.');
    if (password.length < 8) return this.error.set('La contraseña necesita 8 caracteres o más.');
    this.error.set('');
    this.enviando.set(true);
    try {
      await firstValueFrom(
        this.http.post(this.config.api('/api/auth/users'), { nombre: nombre.trim(), email: email.trim(), password, rol }),
      );
      this.creado.set(`Usuario creado: ${nombre.trim()}.`);
      formulario.reset();
    } catch (e) {
      const estado = (e as HttpErrorResponse).status;
      this.error.set(
        estado === 409
          ? 'Ese correo ya está registrado.'
          : estado === 400
            ? 'Revisa el correo y la contraseña: el servidor no los aceptó.'
            : 'No se pudo crear el usuario. Vuelve a intentarlo.',
      );
    } finally {
      this.enviando.set(false);
    }
  }
}
