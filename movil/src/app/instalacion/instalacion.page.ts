import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, IonBackButton, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonSpinner, IonTitle, IonToolbar } from '@ionic/angular';
import { ColaInspecciones, DatosInstalacion, esInstalacion } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Aviso } from '../componentes/aviso';
import { FranjaSync } from '../componentes/franja-sync';
import { PermisoDenegado } from '../componentes/permiso-denegado';
import { distanciaMetros } from '../core/geo';
import { ROLES_SUPERVISION } from '../core/guards';
import { mensajeError } from '../core/mensajes';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { vibrarExito } from '../inspeccion/tacto';
import { distanciaLegible } from '../ruta/progreso';
import { UiBanner, UiBoton, UiTarjeta } from '../ui';
import { ApiInstalacion } from './api-instalacion';
import { GpsMedido, MedidorGps, motivoGps, ubicacionNegada } from './medidor';
import { LimitePrecision, PRECISION_POR_DEFECTO_M, metrosTexto } from './precision';

/** Con «ubicación aproximada» Android da errores de cientos de metros o más. */
const PRECISION_DE_APROXIMADA_M = 100;

/**
 * Fija la ubicación oficial de una ovitrampa con el GPS del teléfono, junto a ella. El técnico
 * instala (pasa por la cola: sirve sin señal) y supervisión reubica (exige conexión). Instalar no
 * crea una inspección: contaría como una lectura de 0 huevos.
 */
@Component({
  selector: 'app-instalacion',
  imports: [
    Aviso, FranjaSync, PermisoDenegado, IonBackButton, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonSpinner, IonTitle,
    IonToolbar, UiBanner, UiBoton, UiTarjeta,
  ],
  styles: `
    .vt-pagina { display: grid; gap: var(--espacio-4); align-content: start; }
    .nombre { margin: 0; font-size: var(--letra-subtitulo); font-weight: var(--peso-etiqueta); color: var(--titulo); overflow-wrap: anywhere; }
    p { margin: 0; }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button defaultHref="/escanear" text="" aria-label="Volver" /></ion-buttons>
        <ion-title>{{ reubica() ? 'Reubicar ovitrampa' : 'Instalar ovitrampa' }}</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="vt-pagina">
        <ui-tarjeta>
          <p class="nombre">{{ titulo() }}</p>
          <p class="ui-texto">{{ reubica() ? 'Ponte junto a la ovitrampa, en su lugar nuevo' : 'Ponte junto a la ovitrampa ya colocada' }}, con el teléfono quieto y a cielo abierto.</p>
        </ui-tarjeta>

        @if (!firma()) {
          <ui-banner tono="alerta">Escanea el código QR de la ovitrampa para continuar.</ui-banner>
        } @else if (permisoNegado()) {
          <app-permiso-denegado permiso="ubicacion" (ahoraNo)="permisoNegado.set(false)" />
        } @else if (hecho()) {
          <ui-banner tono="ok" titulo="Nueva ubicación guardada">Las inspecciones anteriores conservan la suya.</ui-banner>
        } @else {
          <ui-tarjeta titulo="Precisión del GPS">
            <p class="ui-cifra" aria-live="polite">{{ mejor() ? '±' + metros(mejor()!.precision) : '–' }}</p>
            <p class="ui-texto ui-suave">Se necesitan {{ metros(limite()) }} o menos.</p>
            @if (midiendo()) {
              <p class="ui-texto" role="status"><ion-spinner name="dots" /> Midiendo. Tarda entre 10 y 30 segundos.</p>
            } @else {
              <button uiBoton variante="secundario" type="button" (click)="medir()" [disabled]="guardando()">Volver a medir</button>
            }
          </ui-tarjeta>
          @if (!midiendo() && mejor()) {
            @if (sirve()) {
              <ui-banner tono="ok">Ubicación lista.</ui-banner>
            } @else {
              <ui-banner tono="alerta">{{ faltaPrecision() }}</ui-banner>
            }
          }
          @if (metrosDelAnterior(); as d) {
            <p class="ui-texto">Estás a {{ d }} del lugar anterior.</p>
          }
        }
      </div>

      <div slot="fixed" class="vt-flotantes">
        @if (error()) {
          <app-aviso [texto]="error()" [cerrable]="true" (cerrar)="error.set('')" />
        }
      </div>
    </ion-content>

    <ion-footer class="ion-no-border vt-pie">
      <app-franja-sync />
      @if (hecho()) {
        <ion-button class="vt-principal" expand="block" (click)="terminar()">Listo</ion-button>
      } @else {
        <ion-button class="vt-principal" expand="block" (click)="guardar()" [disabled]="!sirve() || midiendo() || guardando()">
          @if (guardando()) { <ion-spinner name="dots" /> } @else { {{ reubica() ? 'Reubicar aquí' : 'Instalar aquí' }} }
        </ion-button>
      }
    </ion-footer>
  `,
})
export class InstalacionPage {
  private readonly medidor = inject(MedidorGps);
  private readonly limites = inject(LimitePrecision);
  private readonly api = inject(ApiInstalacion);
  private readonly cola = inject(ColaInspecciones);
  private readonly sincronizador = inject(Sincronizador);
  private readonly trampas = inject(Trampas);
  private readonly red = inject(Red);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly alertas = inject(AlertController);

  // Del enlace: /instalacion/:objetoId?firma=&nombre=
  readonly objetoId = input.required<string>();
  readonly firma = input<string>();
  readonly nombre = input<string>();

  /** Lo que se hace sale del rol: el servidor aplica la misma regla. */
  readonly reubica = computed(() => ROLES_SUPERVISION.includes(this.sesion.usuario()?.rol ?? ''));
  private readonly anterior = signal<Trampa | undefined>(undefined);
  readonly titulo = computed(() => nombreTrampa({ objeto_id: this.objetoId(), nombre: this.nombre() ?? this.anterior()?.nombre }));
  readonly limite = signal(PRECISION_POR_DEFECTO_M);
  readonly mejor = signal<GpsMedido | null>(null);
  readonly midiendo = signal(false);
  readonly guardando = signal(false);
  readonly permisoNegado = signal(false);
  readonly hecho = signal(false);
  readonly error = signal('');
  readonly metros = metrosTexto;

  readonly sirve = computed(() => {
    const g = this.mejor();
    return !!g && g.precision <= this.limite();
  });
  readonly faltaPrecision = computed(() => {
    const g = this.mejor();
    if (!g) return '';
    const base = `La mejor lectura fue de ${metrosTexto(g.precision)} y se necesitan ${metrosTexto(this.limite())} o menos. Sal a cielo abierto y vuelve a medir.`;
    return g.precision < PRECISION_DE_APROXIMADA_M ? base : `${base} Revisa también que la app tenga permiso de ubicación precisa.`;
  });
  readonly metrosDelAnterior = computed(() => {
    const g = this.mejor();
    const t = this.anterior();
    if (!this.reubica() || !g || !t) return '';
    const [lng, lat] = t.ubicacion.coordinates;
    return distanciaLegible(distanciaMetros(g, { lat, lng }));
  });

  /** Uno por medición: reenviar la misma no la repite en el servidor. */
  private id = crypto.randomUUID();
  private corte?: AbortController;

  async ionViewWillEnter(): Promise<void> {
    this.hecho.set(false);
    this.permisoNegado.set(false);
    this.mejor.set(null);
    this.limite.set(await this.limites.leer());
    this.anterior.set(await this.trampas.buscar(this.objetoId()));
    if (this.firma()) await this.medir();
  }

  ionViewWillLeave(): void {
    this.corte?.abort();
  }

  async medir(): Promise<void> {
    this.corte?.abort();
    const corte = (this.corte = new AbortController());
    this.id = crypto.randomUUID();
    this.error.set('');
    this.mejor.set(null);
    this.midiendo.set(true);
    try {
      const g = await this.medidor.medir({ limite: this.limite(), señal: corte.signal, alMejorar: (m) => this.mejor.set(m) });
      if (g) this.mejor.set(g);
    } catch (e) {
      if (ubicacionNegada(e)) this.permisoNegado.set(true);
      else this.error.set(`No se pudo obtener la ubicación: ${motivoGps(e)}.`);
    } finally {
      if (this.corte === corte) this.midiendo.set(false);
    }
  }

  async guardar(): Promise<void> {
    const gps = this.mejor();
    const usuario = this.sesion.usuario();
    const firma = this.firma();
    if (!gps || !usuario || !firma || !this.sirve() || this.midiendo() || this.guardando()) return;

    this.guardando.set(true);
    this.error.set('');
    try {
      const conectado = await this.red.comprobar();
      if (this.reubica() && !conectado) return this.error.set('Para reubicar hace falta conexión. Vuelve a intentarlo cuando tengas señal.');
      if (!(await this.confirmar(gps))) return;
      const datos: DatosInstalacion = {
        id: this.id, objeto_id: this.objetoId(), firma, gps, capturado_en: new Date().toISOString(), capturado_offline: !conectado,
      };
      if (this.reubica()) {
        await this.api.reubicar(datos);
        this.hecho.set(true);
        void vibrarExito();
        return;
      }
      await this.encolar(datos, usuario.id);
      void this.sincronizador.sincronizar();
      void vibrarExito();
      await this.router.navigateByUrl('/ruta', { replaceUrl: true });
    } catch (e) {
      // El rechazo por precisión trae el límite nuevo
      this.limite.set(await this.limites.leer());
      this.error.set(`No se pudo guardar. ${mensajeError(e)}`);
    } finally {
      this.guardando.set(false);
    }
  }

  terminar(): void {
    void this.router.navigateByUrl('/ajustes', { replaceUrl: true });
  }

  /** Reemplaza la que hubiera de esta misma trampa (al volver a medir una rechazada). */
  private async encolar(datos: DatosInstalacion, usuario: string): Promise<void> {
    const previas = (await this.cola.listar()).filter(
      (p) => p.usuario === usuario && p.id !== datos.id && esInstalacion(p.datos) && p.datos.objeto_id === datos.objeto_id,
    );
    await this.cola.agregar({ id: datos.id, usuario, nombre: `Instalación de ${this.titulo()}`, creado: Date.now(), datos });
    for (const p of previas) await this.cola.quitar(p.id);
  }

  private async confirmar(gps: GpsMedido): Promise<boolean> {
    const alerta = await this.alertas.create({
      header: this.reubica() ? 'Reubicar ovitrampa' : 'Instalar ovitrampa',
      message: `Este será el lugar oficial de ${this.titulo()}, con un error de ${metrosTexto(gps.precision)}. Las inspecciones se harán a menos de 30 m de aquí.`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: this.reubica() ? 'Reubicar' : 'Instalar', role: 'confirm' }],
    });
    await alerta.present();
    return (await alerta.onDidDismiss()).role === 'confirm';
  }
}
