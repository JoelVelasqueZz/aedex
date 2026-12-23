import { Component, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, checkmarkCircleOutline, closeOutline, cloudOfflineOutline, syncOutline, timeOutline, wifiOutline } from 'ionicons/icons';
import { filter } from 'rxjs';
import { EstadoFranja, estadoFranja } from '../cola/estado-sync';
import { ContenidoCola, Sincronizador } from '../cola/sincronizador';
import { Frescura, fechaCorta } from '../core/frescura';
import { Red } from '../core/red';
import { ROL_CIUDADANO, Sesion } from '../core/sesion';

/** Pantallas que muestran datos bajados del servidor: solo ahí tiene sentido «lo último guardado». */
const PANTALLAS_DE_DATOS = ['/ciudadano/inicio', '/ruta', '/revision', '/metricas', '/historial', '/mapa'];
export const muestraDatosGuardados = (url: string): boolean => PANTALLAS_DE_DATOS.some((r) => url === r || url.startsWith(`${r}?`) || url.startsWith(`${r}/`));

/** Qué aviso ya cerró la persona. Se olvida cuando el aviso desaparece o cambia algo relevante. */
@Injectable({ providedIn: 'root' })
export class DescarteAviso {
  readonly firma = signal<string | null>(null);
}

/**
 * Un solo aviso de estado de envío y conexión: sin conexión (con lo guardado en el teléfono),
 * enviando, por enviar o falló. Con todo enviado y con conexión no se dibuja (no ocupa altura).
 * Se cierra con la X o deslizándolo hacia un lado, y vuelve solo si cambia algo relevante (otro
 * pendiente o un error de envío). Al técnico los pendientes se los dice un indicador de la
 * cabecera (IndicadorPendientes); la franja le queda para sin conexión y errores.
 */
@Component({
  selector: 'app-franja-sync',
  imports: [IonButton, IonIcon],
  styles: `
    :host { display: block; }
    .cerrar { flex: none; display: inline-grid; place-items: center; width: var(--tactil); height: var(--tactil); margin: 0; padding: 0; border: 0; background: transparent; color: inherit; cursor: pointer; }
  `,
  template: `
    @if (visible(); as e) {
      <div class="vt-franja vt-franja--{{ e.tipo }}" role="status" (touchstart)="empezar($event)" (touchend)="terminar($event)">
        <ion-icon [name]="e.icono" aria-hidden="true" />
        <span>{{ e.texto }}</span>
        @if (e.accion) {
          <ion-button fill="clear" (click)="actuar(e.accion)">{{ e.accion }}</ion-button>
        }
        <button type="button" class="cerrar" aria-label="Cerrar aviso" (click)="cerrar()">
          <ion-icon name="close-outline" aria-hidden="true" />
        </button>
      </div>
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
  private readonly url = signal(this.router.url);
  private inicioX = 0;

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
    return e && this.descarte.firma() !== this.firma() ? e : null;
  });

  constructor() {
    addIcons({ alertCircleOutline, checkmarkCircleOutline, closeOutline, cloudOfflineOutline, syncOutline, timeOutline, wifiOutline });
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe((e) => this.url.set(e.urlAfterRedirects));
    // Sin aviso que mostrar, el próximo que aparezca ya es otro episodio
    effect(() => {
      if (!this.estado()) untracked(() => this.descarte.firma.set(null));
    });
  }

  cerrar(): void {
    this.descarte.firma.set(this.firma());
  }

  empezar(ev: TouchEvent): void {
    this.inicioX = ev.changedTouches[0]?.clientX ?? 0;
  }

  /** Deslizar hacia un lado cierra el aviso. */
  terminar(ev: TouchEvent): void {
    const x = ev.changedTouches[0]?.clientX ?? this.inicioX;
    if (Math.abs(x - this.inicioX) > 60) this.cerrar();
  }

  actuar(accion: EstadoFranja['accion']): void {
    const ciudadano = this.sesion.usuario()?.rol === ROL_CIUDADANO;
    if (accion === 'Revisar') void this.router.navigateByUrl(ciudadano ? '/ciudadano/mis-reportes' : '/pendientes');
    else void this.cola.sincronizar({ forzar: true });
  }
}
