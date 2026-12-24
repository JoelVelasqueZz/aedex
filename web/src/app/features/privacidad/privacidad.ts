import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';

/**
 * Aviso de privacidad público. Es PROVISIONAL: solo dice lo que está en
 * docs/BORRADOR-PRIVACIDAD.md (la foto de un reporte). No ampliar sin ampliar antes el borrador.
 */
@Component({
  selector: 'app-privacidad',
  imports: [Logo, PieDemo, RouterLink],
  template: `
    <a class="marca" routerLink="/login" aria-label="AEDEX, ir a la entrada"><app-logo />AEDEX</a>
    <main>
      <h1>Privacidad en AEDEX</h1>
      <p class="suave">Versión provisional</p>

      <h2>La foto de tu reporte</h2>
      <p>La foto de tu reporte la ve el equipo técnico y de supervisión de AEDEX, para comprobar el criadero. No mostramos tu nombre ni tu correo junto a la foto.</p>
      <p>Si activas <strong>No publicar mi foto</strong>, la foto sigue siendo visible para el equipo técnico y de supervisión, porque la necesitan para revisar el reporte. Lo que cambia es que nunca se usará en ningún lugar público (por ejemplo, un informe o una página abierta).</p>
      <p>Puedes anular un reporte mientras no se haya atendido: se borra su foto y deja de contar. Puedes borrar todos tus reportes, o tu cuenta, cuando quieras. El registro anulado se conserva, sin foto, hasta que borres todos tus reportes o tu cuenta.</p>

      <h2>Tu cuenta</h2>
      <p><a routerLink="/eliminar-cuenta">Cómo eliminar tu cuenta</a></p>
    </main>
    <app-pie-demo />
  `,
  host: { class: 'lectura-publica' },
})
export class Privacidad {}
