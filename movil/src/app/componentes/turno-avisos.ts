import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

/** De más a menos urgente: problema que pide una acción, información y confirmación. */
export type TipoAviso = 'error' | 'neutro' | 'ok';
const URGENCIA: Record<TipoAviso, number> = { error: 3, neutro: 2, ok: 1 };

interface Anotado {
  id: object;
  tipo: TipoAviso;
  /** Pantalla que lo mostró; null si es de toda la app. */
  ruta: string | null;
}

const camino = (url: string | undefined): string => (url ?? '').split('?')[0];

/** Formularios: mientras se escribe, los avisos de envío esperan, para que nada se mueva bajo el dedo. */
export const esFormulario = (url: string): boolean => /^\/(inspeccion|instalacion)\/|^\/ciudadano\/reportar$/.test(camino(url));

/**
 * Un aviso flotante a la vez en toda la app: gana el más urgente y, entre iguales, el último. Los de
 * una pantalla guardada en el historial de Ionic no cuentan mientras no se ve.
 */
@Injectable({ providedIn: 'root' })
export class TurnoAvisos {
  // En algunas pruebas el enrutador es un doble sin eventos ni dirección
  private readonly router: Partial<Router> = inject(Router);
  readonly ruta = signal(camino(this.router.url));
  private readonly anotados = signal<readonly Anotado[]>([]);
  private readonly quitados = signal<ReadonlyMap<string, string>>(new Map());

  readonly actual = computed(() =>
    this.anotados()
      .filter((a) => a.ruta === null || a.ruta === this.ruta())
      .reduce<Anotado | null>((gana, a) => (!gana || URGENCIA[a.tipo] >= URGENCIA[gana.tipo] ? a : gana), null)?.id ?? null,
  );

  constructor() {
    this.router.events?.subscribe((e) => {
      if (e instanceof NavigationEnd) this.ruta.set(camino(e.urlAfterRedirects));
    });
  }

  anotar(id: object, tipo: TipoAviso, global: boolean): void {
    this.anotados.update((l) => {
      const previo = l.find((a) => a.id === id);
      // La dirección del enrutador ya es la nueva al crear la pantalla; el evento llega un poco después
      const nuevo = { id, tipo, ruta: global ? null : (previo?.ruta ?? camino(this.router.url)) };
      return previo ? l.map((a) => (a === previo ? nuevo : a)) : [...l, nuevo];
    });
  }

  retirar(id: object): void {
    this.anotados.update((l) => (l.some((a) => a.id === id) ? l.filter((a) => a.id !== id) : l));
  }

  /** La persona lo quitó: no vuelve a salir por lo mismo mientras nada cambie. */
  recordarQuitado(clave: string, firma: string): void {
    this.quitados.update((m) => new Map(m).set(clave, firma));
  }

  estaQuitado(clave: string, firma: string): boolean {
    return this.quitados().get(clave) === firma;
  }

  /** Algo cambió (salió bien o la persona lo intentó otra vez): si vuelve a fallar, se avisa. */
  olvidar(clave: string): void {
    this.quitados.update((m) => (m.has(clave) ? new Map([...m].filter(([k]) => k !== clave)) : m));
  }
}
