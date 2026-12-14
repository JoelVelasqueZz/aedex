import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { Sesion } from '../core/sesion';
import { APARIENCIAS, Apariencia, Tema } from '../core/tema';

const NOMBRES: Record<Apariencia, string> = { sistema: 'Sistema', claro: 'Claro', oscuro: 'Oscuro' };

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <a class="saltar" href="#contenido" (click)="saltar($event, contenido)">Saltar al contenido</a>
    <header class="barra">
      <div class="marca">
        <strong>VectorTrack</strong>
        <button type="button" class="menu" [attr.aria-expanded]="abierto()" aria-controls="navegacion" (click)="abierto.set(!abierto())">
          Menú
        </button>
      </div>
      <div id="navegacion" class="cuerpo" [class.abierto]="abierto()">
        <nav aria-label="Principal">
          @for (e of enlaces(); track e.ruta) {
            <a [routerLink]="e.ruta" routerLinkActive="activo" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }">
              {{ e.texto }}
            </a>
          }
        </nav>
        <div class="pie">
          <label for="tema">Tema</label>
          <select id="tema" (change)="cambiarTema($event)">
            @for (a of apariencias; track a) {
              <option [value]="a" [selected]="a === tema.apariencia()">{{ nombres[a] }}</option>
            }
          </select>
          <p class="quien">{{ sesion.usuario()?.email }}<br />{{ rol() }}</p>
          <button type="button" (click)="salir()">Cerrar sesión</button>
        </div>
      </div>
    </header>
    <main id="contenido" #contenido tabindex="-1">
      @if (sesion.porVencer()) {
        <div class="aviso medio" role="alert">
          Tu sesión vence en menos de 2 minutos.
          <button type="button" (click)="sesion.expirar()">Volver a entrar</button>
        </div>
      }
      <router-outlet />
    </main>
  `,
  styles: `
    :host { display: grid; grid-template-columns: 232px minmax(0, 1fr); min-height: 100dvh; }
    .barra { background: var(--barra); color: #fff; display: flex; flex-direction: column; padding: 24px 12px; position: sticky; top: 0; height: 100dvh; overflow-y: auto; }
    .marca { display: flex; justify-content: space-between; align-items: center; padding: 0 12px 24px; font-size: 1.125rem; }
    .cuerpo { display: flex; flex-direction: column; flex: 1; justify-content: space-between; gap: 24px; }
    nav { display: flex; flex-direction: column; gap: 4px; }
    nav a { color: #fff; text-decoration: none; padding: 10px 12px; border-radius: 10px; border-left: 3px solid transparent; }
    nav a:hover { background: rgb(255 255 255 / 0.1); }
    nav a.activo { background: rgb(255 255 255 / 0.16); border-left-color: #f59e0b; font-weight: 600; }
    .pie { display: flex; flex-direction: column; gap: 8px; padding: 0 12px; font-size: 0.875rem; }
    .quien { margin: 8px 0 0; color: #cfe9e5; overflow-wrap: anywhere; }
    .barra button { background: transparent; border-color: rgb(255 255 255 / 0.6); color: #fff; }
    .barra :focus-visible { outline-color: #ffd166; }
    .menu { display: none; }
    main { padding: 32px; min-width: 0; }
    main:focus { outline: none; }
    .saltar { position: absolute; left: 8px; top: -80px; background: var(--superficie); padding: 8px 16px; border-radius: 8px; z-index: 2000; }
    .saltar:focus { top: 8px; }
    @media (max-width: 800px) {
      :host { display: block; }
      .barra { position: static; height: auto; padding: 12px; }
      .marca { padding: 0 4px; }
      .menu { display: inline-block; }
      .cuerpo { display: none; }
      .cuerpo.abierto { display: flex; padding-top: 16px; }
      main { padding: 16px; }
    }
  `,
})
export class Shell {
  protected readonly sesion = inject(Sesion);
  protected readonly tema = inject(Tema);
  private readonly router = inject(Router);
  protected readonly abierto = signal(false);
  protected readonly apariencias = APARIENCIAS;
  protected readonly nombres = NOMBRES;

  protected readonly rol = computed(() => (this.sesion.usuario()?.rol === 'ADMIN' ? 'Administración' : 'Supervisión'));
  protected readonly enlaces = computed(() => [
    { ruta: '/', texto: 'Resumen' },
    { ruta: '/mapa', texto: 'Mapa' },
    { ruta: '/inspecciones', texto: 'Inspecciones' },
    { ruta: '/alertas', texto: 'Alertas' },
    ...(this.sesion.usuario()?.rol === 'ADMIN' ? [{ ruta: '/usuarios', texto: 'Usuarios' }] : []),
  ]);

  constructor() {
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.abierto.set(false));
  }

  protected cambiarTema(e: Event): void {
    this.tema.elegir((e.target as HTMLSelectElement).value as Apariencia);
  }

  protected saltar(e: Event, destino: HTMLElement): void {
    e.preventDefault(); // con <base href="/"> el ancla llevaría a la raíz
    destino.focus();
  }

  protected salir(): void {
    this.sesion.usar(null);
    void this.router.navigateByUrl('/login');
  }
}
