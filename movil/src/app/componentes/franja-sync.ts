import { Component, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { EstadoFranja, estadoFranja } from '../cola/estado-sync';
import { ContenidoCola, Sincronizador } from '../cola/sincronizador';
import { Frescura, fechaCorta } from '../core/frescura';
import { Red } from '../core/red';
import { ROL_CIUDADANO, Sesion } from '../core/sesion';
import { Aviso } from './aviso';
import { TurnoAvisos, esFormulario } from './turno-avisos';

/** Pantallas que muestran datos bajados del servidor: solo ahí tiene sentido «lo último guardado». */
const PANTALLAS_DE_DATOS = ['/ciudadano/inicio', '/ruta', '/revision', '/metricas', '/historial', '/mapa'];
export const muestraDatosGuardados = (url: string): boolean => PANTALLAS_DE_DATOS.some((r) => url === r || url.startsWith(`${r}?`) || url.startsWith(`${r}/`));

/** Qué aviso ya cerró la persona. Se olvida cuando el aviso desaparece o cambia algo relevante. */
@Injectable({ providedIn: 'root' })
export class DescarteAviso {
  readonly firma = signal<string | null>(null);
}

/**
 * Un solo aviso de estado de envío y conexión: sin conexión (con lo guardado en el teléfono), por
 * enviar o falló. Con todo enviado y con conexión no se dibuja. Quitado, vuelve solo si cambia algo
 * relevante (otro pendiente o un error de envío). Al técnico los pendientes se los dice un indicador
 * de la cabecera (IndicadorPendientes). Dentro de un formulario espera.
 */
@Component({
  selector: 'app-franja-sync',
  imports: [Aviso],
  template: `
    @if (visible(); as e) {
      <app-aviso [tipo]="e.tipo === 'error' ? 'error' : 'neutro'" [icono]="e.icono" [texto]="e.texto" [accion]="e.accion" global
        (actuar)="actuar(e.accion)" (cerrar)="cerrar()" />
    }
  `,
})
export class FranjaSync {
  private readonly cola = inject(Sincronizador);
  private readonly contenido = inject(ContenidoCola);
  private readonly red = inject(Red);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly frescura = inject(Frescura);
  private readonly descarte = inject(DescarteAviso);
  private readonly url = inject(TurnoAvisos).ruta;

  readonly estado = computed(() => {
    const rol = this.sesion.usuario()?.rol;
    const f = this.frescura.fecha();
    const nota = muestraDatosGuardados(this.url()) ? (f ? `datos del ${fechaCorta(f)}` : 'viendo lo último guardado') : '';
    return estadoFranja(
      {
        conectado: this.red.conectado(),
        esperaWifi: this.red.enEsperaDeWifi(),
        enviando: this.cola.enviando(),
        pendientes: this.cola.pendientes(),
        rechazadas: this.cola.rechazadas(),
        fallo: this.cola.fallo(),
        ciudadano: rol === ROL_CIUDADANO,
        conInstalaciones: this.contenido.conInstalaciones(),
        // La hora del último envío la dice ConfirmacionEnvio
        ultimoEnvio: null,
        ahora: 0,
      },
      !!rol && rol !== ROL_CIUDADANO,
      nota,
    );
  });

  /** Lo que cuenta como «algo nuevo»: otro pendiente, otro error o volver a quedarse sin conexión. */
  private readonly firma = computed(() => `${this.red.conectado()}|${this.cola.pendientes()}|${this.cola.rechazadas()}|${this.cola.fallo()}`);

  readonly visible = computed(() => {
    const e = this.estado();
    // «Enviando» dura un instante y ya lo dice la Cola: aquí solo haría parpadear la pantalla
    if (esFormulario(this.url()) || (e?.icono === 'sync-outline' && !e.accion)) return null;
    // La Cola explica en su lista qué falta enviar y por qué
    if (this.url() === '/pendientes') return null;
    // Mis reportes ya lo tiene arriba, con su motivo y su «Corregir»
    if (this.url() === '/ciudadano/mis-reportes' && e?.accion === 'Corregir') return null;
    return e && this.descarte.firma() !== this.firma() ? e : null;
  });

  constructor() {
    // Sin aviso que mostrar, el próximo que aparezca ya es otro episodio
    effect(() => {
      if (!this.estado()) untracked(() => this.descarte.firma.set(null));
    });
  }

  cerrar(): void {
    this.descarte.firma.set(this.firma());
  }

  actuar(accion: EstadoFranja['accion']): void {
    const ciudadano = this.sesion.usuario()?.rol === ROL_CIUDADANO;
    if (accion === 'Corregir') void this.router.navigateByUrl(ciudadano ? '/ciudadano/mis-reportes' : '/pendientes');
    else void this.cola.sincronizar({ forzar: true });
  }
}
