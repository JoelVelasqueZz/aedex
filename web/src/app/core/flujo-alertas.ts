import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import type { Alerta } from './alertas-api';
import { Config } from './config';
import { Sesion, motivoDe401 } from './sesion';

export type EstadoFlujo = 'conectando' | 'abierto' | 'reconectando' | 'cerrado';

export interface EventoSSE {
  evento: string;
  datos: string;
  id: string;
}

const ESPERA_INICIAL_MS = 1_000;
const ESPERA_MAXIMA_MS = 30_000;
/** El servidor manda un latido cada 25 s: sin nada en este tiempo, la conexión está muerta. */
const SILENCIO_MS = 60_000;
const IDS_RECORDADOS = 500;

/** Devuelve una función que recibe el texto según llega, en trozos de cualquier tamaño. */
export function lectorSSE(alEvento: (e: EventoSSE) => void, alReintento: (ms: number) => void = () => {}) {
  let resto = '';
  let datos: string[] = [];
  let evento = '';
  let id = '';
  return (trozo: string) => {
    // Un «\r» al final puede ser medio «\r\n»: se espera al siguiente trozo
    const lineas = (resto + trozo).split(/\r\n|\r(?!$)|\n/);
    resto = lineas.pop()!;
    for (const linea of lineas) {
      if (!linea) {
        if (datos.length) alEvento({ evento: evento || 'message', datos: datos.join('\n'), id });
        datos = [];
        evento = '';
        continue;
      }
      const corte = linea.indexOf(':');
      if (corte === 0) continue; // comentario
      const campo = corte < 0 ? linea : linea.slice(0, corte);
      const valor = corte < 0 ? '' : linea.slice(corte + 1).replace(/^ /, '');
      if (campo === 'data') datos.push(valor);
      else if (campo === 'event') evento = valor;
      else if (campo === 'id') id = valor;
      else if (campo === 'retry' && /^\d+$/.test(valor)) alReintento(Number(valor));
    }
  };
}

const esperar = (ms: number, corte: AbortSignal) =>
  new Promise<void>((resolver) => {
    const fin = () => {
      clearTimeout(reloj);
      corte.removeEventListener('abort', fin);
      resolver();
    };
    const reloj = setTimeout(fin, ms);
    corte.addEventListener('abort', fin);
  });

/**
 * Alertas en vivo por SSE. Se usa `fetch` y no `EventSource` porque el token va en la cabecera
 * `Authorization` (nunca en la URL). Se cierra al salir del panel o quedarse sin sesión.
 */
@Injectable({ providedIn: 'root' })
export class FlujoAlertas {
  private readonly sesion = inject(Sesion);
  private readonly config = inject(Config);
  private readonly actual = signal<EstadoFlujo>('cerrado');
  private readonly vueltas = signal(0);
  private readonly oyentes = new Set<(a: Alerta) => void>();
  private readonly vistas = new Set<string>();
  private control?: AbortController;
  private ultimoId = '';
  private minimoMs = 0;

  readonly estado = this.actual.asReadonly();
  /** Sube cada vez que se recupera la conexión: quien muestre listas debe recargarlas. */
  readonly reconexiones = this.vueltas.asReadonly();

  constructor() {
    effect(() => {
      if (!this.sesion.usuario()) untracked(() => this.cerrar());
    });
  }

  /** Cada alerta llega una sola vez. Devuelve cómo darse de baja. */
  alRecibir(oyente: (a: Alerta) => void): () => void {
    this.oyentes.add(oyente);
    return () => this.oyentes.delete(oyente);
  }

  conectar(): void {
    if (this.control) return;
    this.control = new AbortController();
    void this.mantener(this.control.signal);
  }

  cerrar(): void {
    this.control?.abort();
    this.control = undefined;
    this.ultimoId = '';
    this.vistas.clear();
    this.actual.set('cerrado');
  }

  private async mantener(corte: AbortSignal): Promise<void> {
    let intento = 0;
    let conectadoAntes = false;
    this.actual.set('conectando');
    while (!corte.aborted) {
      const { token } = this.sesion;
      if (!token || this.sesion.vencida()) return this.cerrar();
      try {
        const cabeceras: Record<string, string> = { Accept: 'text/event-stream', Authorization: `Bearer ${token}` };
        if (this.ultimoId) cabeceras['Last-Event-ID'] = this.ultimoId;
        const r = await fetch(this.config.api('/api/notificaciones/stream'), { headers: cabeceras, signal: corte, cache: 'no-store' });
        if (corte.aborted) return void r.body?.cancel().catch(() => {});
        if (r.status === 401) {
          const cuerpo = await r.json().catch(() => null);
          // Si mientras tanto se entró de nuevo, se reconecta con el token actual
          if (token === this.sesion.token) return this.sesion.expirar(motivoDe401(cuerpo));
          continue;
        }
        if (r.status === 403) return this.cerrar();
        if (r.ok && r.body) {
          this.actual.set('abierto');
          if (conectadoAntes) this.vueltas.update((n) => n + 1);
          conectadoAntes = true;
          intento = 0;
          await this.leer(r.body, corte);
        } else {
          await r.body?.cancel();
        }
      } catch {
        // red caída o flujo cortado: se reintenta
      }
      if (corte.aborted) return;
      this.actual.set('reconectando');
      const base = Math.max(this.minimoMs, ESPERA_INICIAL_MS * 2 ** intento++);
      await esperar(Math.min(ESPERA_MAXIMA_MS, base * (1 + Math.random() * 0.2)), corte);
    }
  }

  private async leer(cuerpo: ReadableStream<Uint8Array>, corte: AbortSignal): Promise<void> {
    const lector = cuerpo.getReader();
    const texto = new TextDecoder();
    const interpretar = lectorSSE(
      (e) => this.entregar(e),
      (ms) => (this.minimoMs = Math.min(ms, ESPERA_MAXIMA_MS)),
    );
    const soltar = () => void lector.cancel().catch(() => {});
    corte.addEventListener('abort', soltar);
    let silencio: ReturnType<typeof setTimeout> | undefined;
    try {
      for (;;) {
        clearTimeout(silencio);
        silencio = setTimeout(soltar, SILENCIO_MS);
        const { done, value } = await lector.read();
        if (done || corte.aborted) return;
        interpretar(texto.decode(value, { stream: true }));
      }
    } finally {
      clearTimeout(silencio);
      corte.removeEventListener('abort', soltar);
    }
  }

  private entregar({ evento, datos, id }: EventoSSE): void {
    if (evento !== 'alerta') return;
    let alerta: Alerta;
    try {
      alerta = JSON.parse(datos);
    } catch {
      return;
    }
    this.ultimoId = id || alerta.id;
    if (this.vistas.has(alerta.id)) return;
    this.vistas.add(alerta.id);
    if (this.vistas.size > IDS_RECORDADOS) this.vistas.delete(this.vistas.values().next().value!);
    this.oyentes.forEach((o) => o(alerta));
  }
}
