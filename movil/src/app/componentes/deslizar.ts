import { Directive, ElementRef, inject, output } from '@angular/core';

/** En los bordes manda el gesto «volver» de Android. */
const BORDE = 24;
/** Hasta aquí todavía puede ser un toque. */
const DECIDIR = 8;
const RAPIDO = 0.5; // px por ms

/**
 * Quitar deslizando a un lado: sigue el dedo y vuelve a su sitio si no se desliza lo suficiente. Un
 * dedo de verdad sale inclinado o en arco: se espera a que el gesto sea más horizontal que vertical, sin
 * darlo por perdido al primer desvío. Los avisos van fuera de las listas, así que el navegador no
 * necesita ningún gesto aquí (`touch-action: none`); con `pan-y` lo cancelaba al primer temblor.
 */
@Directive({
  selector: '[vtDeslizar]',
  host: {
    '[style.touch-action]': "'none'",
    '(pointerdown)': 'empezar($event)',
    '(pointermove)': 'mover($event)',
    '(pointerup)': 'soltar($event)',
    '(pointercancel)': 'volver()',
  },
})
export class Deslizar {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private inicio: { x: number; y: number; t: number } | null = null;
  private horizontal = false;
  private arrastrado = false;

  /** Empieza a moverse: quien lo usa puede parar su reloj. */
  readonly agarrar = output<void>();
  readonly soltado = output<void>();
  readonly descartar = output<void>();

  constructor() {
    // En la captura: soltar encima de un botón después de arrastrar no lo pulsa
    this.el.addEventListener('click', (e) => this.alTocar(e), true);
  }

  protected empezar(e: PointerEvent): void {
    this.arrastrado = false;
    if (e.button || e.clientX < BORDE || e.clientX > window.innerWidth - BORDE) return;
    this.inicio = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    this.horizontal = false;
  }

  protected mover(e: PointerEvent): void {
    if (!this.inicio) return;
    const dx = e.clientX - this.inicio.x;
    const dy = e.clientY - this.inicio.y;
    if (!this.horizontal) {
      if (Math.abs(dx) < DECIDIR || Math.abs(dx) <= Math.abs(dy)) return;
      this.horizontal = this.arrastrado = true;
      this.el.setPointerCapture?.(e.pointerId);
      this.agarrar.emit();
    }
    this.poner(dx, 'none');
  }

  protected soltar(e: PointerEvent): void {
    if (!this.inicio || !this.horizontal) {
      this.inicio = null;
      return;
    }
    const dx = e.clientX - this.inicio.x;
    const ancho = this.el.offsetWidth || window.innerWidth;
    const veloz = Math.abs(dx) / Math.max(1, e.timeStamp - this.inicio.t) > RAPIDO && Math.abs(dx) > 40;
    if (Math.abs(dx) < Math.min(120, ancho * 0.35) && !veloz) return this.volver();
    this.inicio = null;
    this.poner(Math.sign(dx) * (ancho + BORDE), '');
    this.descartar.emit();
  }

  protected volver(): void {
    const movido = this.horizontal && !!this.inicio;
    this.inicio = null;
    this.horizontal = false;
    if (!movido) return;
    this.el.style.transition = '';
    this.el.style.transform = this.el.style.opacity = '';
    this.soltado.emit();
  }

  private alTocar(e: Event): void {
    if (this.arrastrado) {
      e.stopPropagation();
      e.preventDefault();
    }
    this.arrastrado = false;
  }

  private poner(dx: number, transicion: string): void {
    this.el.style.transition = transicion;
    this.el.style.transform = `translateX(${dx}px)`;
    this.el.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / (this.el.offsetWidth || window.innerWidth)));
  }
}
