import { Injectable, computed, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { activarTacto } from '../inspeccion/tacto';

export type Apariencia = 'sistema' | 'claro' | 'oscuro';
export type TamanoTexto = 'normal' | 'grande' | 'muy-grande';
/** Con qué conexión se envían las inspecciones. */
export type RedEnvio = 'todas' | 'wifi';

export interface ValoresAjustes {
  apariencia: Apariencia;
  texto: TamanoTexto;
  /** Alto contraste: texto y bordes al máximo. */
  contraste: boolean;
  /** null: lo que diga el sistema (prefers-reduced-motion). */
  reducirMovimiento: boolean | null;
  vibracion: boolean;
  envio: RedEnvio;
  /** Apagado: nada sale hasta que se toque «Sincronizar ahora». */
  envioAutomatico: boolean;
}

export const PREDETERMINADOS: ValoresAjustes = {
  apariencia: 'sistema',
  texto: 'normal',
  contraste: false,
  reducirMovimiento: null,
  vibracion: true,
  envio: 'todas',
  envioAutomatico: true,
};

const CLAVE = 'ajustes';
/**
 * Copia en localStorage que lee el script de index.html antes del primer pintado:
 * Preferences es asíncrono en Android y llegaría tarde (parpadeo).
 */
export const CLAVE_ESPEJO = 'vt-ajustes';

const uno = <T>(valor: unknown, validos: readonly T[], porDefecto: T): T =>
  validos.includes(valor as T) ? (valor as T) : porDefecto;

/** Lo guardado puede venir de otra versión o estar dañado: se toma solo lo válido. */
export function normalizar(guardado: unknown): ValoresAjustes {
  const g = (guardado && typeof guardado === 'object' ? guardado : {}) as Record<string, unknown>;
  const p = PREDETERMINADOS;
  return {
    apariencia: uno(g['apariencia'], ['sistema', 'claro', 'oscuro'] as const, p.apariencia),
    texto: uno(g['texto'], ['normal', 'grande', 'muy-grande'] as const, p.texto),
    contraste: uno(g['contraste'], [true, false], p.contraste),
    reducirMovimiento: uno(g['reducirMovimiento'], [true, false, null], p.reducirMovimiento),
    vibracion: uno(g['vibracion'], [true, false], p.vibracion),
    envio: uno(g['envio'], ['todas', 'wifi'] as const, p.envio),
    envioAutomatico: uno(g['envioAutomatico'], [true, false], p.envioAutomatico),
  };
}

function leerEspejo(): ValoresAjustes {
  try {
    return normalizar(JSON.parse(localStorage.getItem(CLAVE_ESPEJO) ?? '{}'));
  } catch {
    return { ...PREDETERMINADOS };
  }
}

/** Preferencias del teléfono (pantalla Ajustes). Preferences es la fuente; localStorage, su espejo. */
@Injectable({ providedIn: 'root' })
export class Ajustes {
  // Se arranca con el espejo para que la primera vista ya coincida con lo pintado
  private readonly valores = signal<ValoresAjustes>(leerEspejo());

  readonly apariencia = computed(() => this.valores().apariencia);
  readonly texto = computed(() => this.valores().texto);
  readonly contraste = computed(() => this.valores().contraste);
  readonly reducirMovimiento = computed(() => this.valores().reducirMovimiento);
  readonly vibracion = computed(() => this.valores().vibracion);
  readonly envio = computed(() => this.valores().envio);
  readonly envioAutomatico = computed(() => this.valores().envioAutomatico);

  constructor() {
    activarTacto(this.valores().vibracion);
  }

  async cargar(): Promise<void> {
    const { value } = await Preferences.get({ key: CLAVE });
    if (value !== null) {
      try {
        this.usar(normalizar(JSON.parse(value)));
      } catch {
        this.usar({ ...PREDETERMINADOS });
      }
    } else {
      this.usar(this.valores());
    }
  }

  async poner<K extends keyof ValoresAjustes>(clave: K, valor: ValoresAjustes[K]): Promise<void> {
    this.usar({ ...this.valores(), [clave]: valor });
    await Preferences.set({ key: CLAVE, value: JSON.stringify(this.valores()) });
  }

  private usar(v: ValoresAjustes): void {
    this.valores.set(v);
    activarTacto(v.vibracion);
    try {
      localStorage.setItem(CLAVE_ESPEJO, JSON.stringify(v));
    } catch {
      // Sin localStorage solo se pierde el arranque sin parpadeo
    }
  }
}
