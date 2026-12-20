import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';

@Component({
  selector: 'app-sin-acceso',
  imports: [Logo, PieDemo, RouterLink],
  template: `
    <main class="panel">
      <app-logo />
      <h1>Sin acceso</h1>
      <p>Tu rol no puede usar esta parte del panel, que es para supervisión y administración. Las inspecciones de campo se hacen en la app móvil.</p>
      <a routerLink="/login">Entrar con otra cuenta</a>
    </main>
    <app-pie-demo />
  `,
  styles: `:host { display: grid; grid-template-rows: 1fr auto; place-items: center; min-height: 100dvh; padding: var(--espacio-4); } main { display: flex; flex-direction: column; align-items: flex-start; gap: var(--espacio-4); max-width: 480px; } h1, p { margin: 0; }`,
})
export class SinAcceso {}
