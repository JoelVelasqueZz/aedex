import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Ajustes, ValoresAjustes } from './ajustes';

export interface Sistema {
  oscuro: boolean;
  /** prefers-reduced-motion */
  quieto: boolean;
}

export interface Visual {
  oscuro: boolean;
  grande: boolean;
  muyGrande: boolean;
  contraste: boolean;
  sinMovimiento: boolean;
}

/** Lo que se ve, según los ajustes y el sistema. El script de index.html repite esta regla. */
export function visual(
  a: Pick<ValoresAjustes, 'apariencia' | 'texto' | 'reducirMovimiento'> & { contraste?: boolean },
  s: Sistema,
): Visual {
  return {
    oscuro: a.apariencia === 'oscuro' || (a.apariencia === 'sistema' && s.oscuro),
    grande: a.texto === 'grande',
    muyGrande: a.texto === 'muy-grande',
    contraste: a.contraste ?? false,
    sinMovimiento: a.reducirMovimiento ?? s.quieto,
  };
}

export const CLASES = {
  oscuro: 'ion-palette-dark',
  grande: 'vt-texto-grande',
  muyGrande: 'vt-texto-muy-grande',
  contraste: 'vt-contraste',
  sinMovimiento: 'vt-sin-movimiento',
} as const;

/** Configuración global de Ionic (window.Ionic.config); permite cambiarla sin reiniciar. */
interface ConfigIonic {
  set(clave: string, valor: unknown): void;
}

/**
 * Aplica apariencia, tamaño de texto y movimiento al documento y sigue los cambios
 * del sistema mientras la app está abierta.
 */
@Injectable({ providedIn: 'root' })
export class Tema {
  private readonly ajustes = inject(Ajustes);
  private readonly documento = inject(DOCUMENT);
  private readonly sistema = signal<Sistema>({ oscuro: false, quieto: false });

  readonly actual = computed(() =>
    visual(
      {
        apariencia: this.ajustes.apariencia(),
        texto: this.ajustes.texto(),
        contraste: this.ajustes.contraste(),
        reducirMovimiento: this.ajustes.reducirMovimiento(),
      },
      this.sistema(),
    ),
  );
  /** Para mostrar el valor del interruptor cuando sigue al sistema. */
  readonly sistemaQuieto = computed(() => this.sistema().quieto);

  constructor() {
    const vista = this.documento.defaultView;
    const oscuro = vista?.matchMedia?.('(prefers-color-scheme: dark)');
    const quieto = vista?.matchMedia?.('(prefers-reduced-motion: reduce)');
    const leer = () => this.sistema.set({ oscuro: !!oscuro?.matches, quieto: !!quieto?.matches });
    leer();
    oscuro?.addEventListener?.('change', leer);
    quieto?.addEventListener?.('change', leer);
    effect(() => this.aplicar(this.actual()));
  }

  /**
   * La barra superior usa la superficie del tema: iconos oscuros en claro y claros en oscuro.
   * El color de fondo solo lo admite Android hasta el 14; desde el 15 el sistema lo
   * ignora y se ve la barra de la app por detrás.
   */
  private pintarBarraDeEstado(oscuro: boolean): void {
    if (!Capacitor.isNativePlatform()) {
      // El color que usa el navegador alrededor de la app, también añadida a la pantalla de inicio
      const fondo = getComputedStyle(this.documento.documentElement).getPropertyValue('--superficie').trim();
      if (fondo) this.documento.querySelector('meta[name="theme-color"]')?.setAttribute('content', fondo);
      return;
    }
    const ignorar = () => undefined;
    void StatusBar.setStyle({ style: oscuro ? Style.Dark : Style.Light }).catch(ignorar);
    if (Capacitor.getPlatform() !== 'android') return;
    const color = getComputedStyle(this.documento.documentElement).getPropertyValue('--superficie').trim();
    if (color) void StatusBar.setBackgroundColor({ color }).catch(ignorar);
  }

  private aplicar(v: Visual): void {
    const raiz = this.documento.documentElement;
    for (const clave of Object.keys(CLASES) as (keyof Visual)[]) raiz.classList.toggle(CLASES[clave], v[clave]);
    const ionic = (this.documento.defaultView as unknown as { Ionic?: { config?: ConfigIonic } } | null)?.Ionic;
    ionic?.config?.set?.('animated', !v.sinMovimiento);
    this.pintarBarraDeEstado(v.oscuro);
  }
}
