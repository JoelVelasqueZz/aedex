import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, output, signal } from '@angular/core';
import { ROLES_PERSONAL } from './roles';
import { UsuariosApi } from './usuarios-api';

@Component({
  selector: 'app-alta-usuario',
  template: `
    <form (submit)="crear($event, formulario, nombre.value, email.value, clave.value, rol.value)" #formulario novalidate>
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
  `,
  styles: `form { display: flex; flex-direction: column; gap: var(--espacio-2); } button { margin-top: var(--espacio-4); align-self: flex-start; }`,
})
export class AltaUsuario {
  private readonly api = inject(UsuariosApi);
  readonly alta = output<void>();
  protected readonly roles = ROLES_PERSONAL;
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
      await this.api.crear({ nombre: nombre.trim(), email: email.trim(), password, rol });
      this.creado.set(`Usuario creado: ${nombre.trim()}.`);
      formulario.reset();
      this.alta.emit();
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
