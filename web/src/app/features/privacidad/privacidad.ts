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
    <main class="panel">
      <app-logo />
      <h1>Privacidad en AEDEX</h1>
      <p class="provisional">Versión provisional</p>

      <h2>La foto de tu reporte</h2>
      <p>La foto de tu reporte la ve el equipo técnico y de supervisión de AEDEX, para comprobar el criadero. No mostramos tu nombre ni tu correo junto a la foto.</p>
      <p>Si activas <strong>No publicar mi foto</strong>, la foto sigue siendo visible para el equipo técnico y de supervisión, porque la necesitan para revisar el reporte. Lo que cambia es que nunca se usará en ningún lugar público (por ejemplo, un informe o una página abierta).</p>
      <p>Puedes borrar un reporte, y su foto, cuando quieras desde «Mis reportes».</p>

      <p><a routerLink="/eliminar-cuenta">Cómo eliminar tu cuenta</a></p>
    </main>
    <app-pie-demo />
  `,
  styles: `
    :host { display: grid; grid-template-rows: 1fr auto; justify-items: center; min-height: 100dvh; padding: var(--espacio-4); }
    main { display: flex; flex-direction: column; align-items: flex-start; gap: var(--espacio-4); max-width: 640px; padding-block: var(--espacio-5); }
    h1, h2, p { margin: 0; }
    .provisional { padding: var(--espacio-1) var(--espacio-3); border: 1px solid currentColor; border-radius: var(--radio-s); color: var(--suave); font-size: var(--letra-etiqueta); }
  `,
})
export class Privacidad {}
