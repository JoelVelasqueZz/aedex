import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-sin-acceso',
  imports: [RouterLink],
  template: `
    <main>
      <h1>Sin acceso</h1>
      <p>Tu rol no puede usar esta parte del panel, que es para supervisión y administración. Las inspecciones de campo se hacen en la app móvil.</p>
      <a routerLink="/login">Entrar con otra cuenta</a>
    </main>
  `,
  styles: `main { max-width: 52ch; margin: 0 auto; padding: 96px 24px; }`,
})
export class SinAcceso {}
