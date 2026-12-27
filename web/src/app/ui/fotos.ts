import { Component, DestroyRef, ElementRef, afterRenderEffect, booleanAttribute, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Esqueleto } from './esqueleto';
import { Icono } from './icono';

export interface Foto {
  id: string;
  /** Qué se ve; lo leen los lectores de pantalla. */
  alt: string;
  /** Texto corto bajo la miniatura, por ejemplo la fecha. */
  pie?: string;
  mini: () => Promise<Blob>;
  /** Solo si `mini` no es ya la foto entera. */
  completa?: () => Promise<Blob>;
}

interface Vista extends Foto {
  url: string;
  error: boolean;
}

/** Fotos con sesión: se piden con el token, se amplían al tocarlas y se sueltan de la memoria al irse. */
@Component({
  selector: 'app-fotos',
  imports: [Esqueleto, Icono],
  host: { '[class.ancha]': 'ancha()' },
  template: `
    <ul>
      @for (f of vistas(); track f.id) {
        <li>
          @if (f.url) {
            <button type="button" class="miniatura" [attr.aria-label]="'Ampliar: ' + f.alt" (click)="ampliar(f, $event)"><img [src]="f.url" [alt]="f.alt" /></button>
          } @else if (f.error) {
            <p class="aviso error" role="alert">No se pudo cargar la foto.</p>
            <button type="button" (click)="traer(f)">Reintentar</button>
          } @else {
            <app-esqueleto [lineas]="1" />
          }
          @if (f.pie) { <span class="pie">{{ f.pie }}</span> }
        </li>
      }
    </ul>
    @if (ampliada(); as f) {
      <dialog #grande [attr.aria-label]="f.alt" (keydown.escape)="$event.preventDefault(); $event.stopPropagation(); cerrar()" (close)="cerrar()" (click)="fondo($event)">
        <button type="button" class="cerrar" aria-label="Cerrar foto" (click)="cerrar()"><app-icono nombre="cerrar" /></button>
        <img [src]="entera() || f.url" [alt]="f.alt" />
        @if (falloEntera()) { <p class="aviso error" role="alert">No se pudo cargar en tamaño completo.</p> }
      </dialog>
    }
  `,
  styles: `
    ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: var(--espacio-3); margin: 0; padding: 0; list-style: none; }
    li { min-width: 0; }
    p { margin: 0 0 var(--espacio-2); }
    .miniatura { display: block; width: 100%; max-width: 168px; min-height: 0; padding: 0; overflow: hidden; border-radius: var(--radio-s); background: none; cursor: zoom-in; }
    .miniatura img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
    :host(.ancha) ul { grid-template-columns: minmax(0, 1fr); }
    :host(.ancha) .miniatura { max-width: none; }
    :host(.ancha) .miniatura img { height: auto; aspect-ratio: auto; }
    .pie { display: block; padding-top: var(--espacio-1); color: var(--suave); font-size: var(--letra-detalle); }
    dialog { max-width: calc(100vw - 2 * var(--espacio-4)); max-height: calc(100dvh - 2 * var(--espacio-4)); padding: var(--espacio-3); overflow: auto; border: 0; border-radius: var(--radio-l); background: var(--superficie); color: var(--texto); }
    dialog::backdrop { background: var(--velo); }
    dialog img { display: block; max-width: 100%; max-height: calc(100dvh - 128px); margin: 0 auto; border-radius: var(--radio-s); }
    dialog p { margin: var(--espacio-3) 0 0; }
    .cerrar { display: flex; align-items: center; justify-content: center; width: var(--control); margin: 0 0 var(--espacio-2) auto; padding: 0; border-color: transparent; background: none; }
  `,
})
export class Fotos {
  readonly fotos = input.required<Foto[]>();
  /** Una por fila, a todo el ancho y sin recortar. */
  readonly ancha = input(false, { transform: booleanAttribute });

  protected readonly vistas = signal<Vista[]>([]);
  protected readonly ampliada = signal<Vista | null>(null);
  protected readonly entera = signal('');
  protected readonly falloEntera = signal(false);
  private readonly grande = viewChild<ElementRef<HTMLDialogElement>>('grande');
  private origen: HTMLElement | null = null;
  /** Cambia con cada juego de fotos y cada ampliación: lo que llegue tarde se descarta. */
  private turno = 0;
  private turnoEntera = 0;

  constructor() {
    effect(() => {
      const nuevas = this.fotos();
      untracked(() => {
        if (nuevas.map((f) => f.id).join() === this.vistas().map((f) => f.id).join()) return;
        this.soltar();
        this.vistas.set(nuevas.map((f) => ({ ...f, url: '', error: false })));
        for (const f of this.vistas()) void this.traer(f);
      });
    });
    // Diálogo nativo: queda sobre el panel lateral y retiene el foco
    afterRenderEffect(() => {
      const d = this.grande()?.nativeElement;
      if (d && !d.open) d.showModal?.();
    });
    inject(DestroyRef).onDestroy(() => this.soltar());
  }

  protected async traer(foto: Vista): Promise<void> {
    const turno = this.turno;
    const poner = (cambio: Partial<Vista>) => this.vistas.update((l) => l.map((f) => (f.id === foto.id ? { ...f, ...cambio } : f)));
    poner({ error: false });
    try {
      const imagen = await foto.mini();
      if (turno === this.turno) poner({ url: URL.createObjectURL(imagen) });
    } catch {
      if (turno === this.turno) poner({ error: true });
    }
  }

  protected async ampliar(foto: Vista, e: Event): Promise<void> {
    this.origen = e.currentTarget as HTMLElement;
    this.ampliada.set(foto);
    if (!foto.completa) return;
    const turno = ++this.turnoEntera;
    try {
      const imagen = await foto.completa();
      if (turno === this.turnoEntera) this.entera.set(URL.createObjectURL(imagen));
    } catch {
      if (turno === this.turnoEntera) this.falloEntera.set(true);
    }
  }

  protected cerrar(): void {
    if (!this.ampliada()) return;
    this.soltarEntera();
    this.origen?.focus();
  }

  /** Tocar fuera de la foto también la cierra. */
  protected fondo(e: Event): void {
    if (e.target === this.grande()?.nativeElement) this.cerrar();
  }

  private soltarEntera(): void {
    this.turnoEntera++;
    this.grande()?.nativeElement.close?.();
    if (this.entera()) URL.revokeObjectURL(this.entera());
    this.entera.set('');
    this.falloEntera.set(false);
    this.ampliada.set(null);
  }

  private soltar(): void {
    this.turno++;
    this.soltarEntera();
    for (const f of this.vistas()) if (f.url) URL.revokeObjectURL(f.url);
  }
}
