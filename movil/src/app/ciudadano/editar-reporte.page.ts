import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ActionSheetController, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonSpinner, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline, chevronForward } from 'ionicons/icons';
import { ColaInspecciones, Pendiente, esReporte, fotosDe } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Canton } from '../core/canton';
import { Posicion } from '../core/geo';
import { mensajeError, puntuar } from '../core/mensajes';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { motivoGps } from '../instalacion/medidor';
import { obtenerGps } from '../inspeccion/dispositivo';
import { UiBanner, UiBoton, UiInterruptor, UiSkeleton } from '../ui';
import { ApiReportes, CuerpoReporte } from './api-reportes';
import { pedirCanton } from './elegir-canton';
import { IconoCriadero } from './icono-criadero';
import {
  EstadoReporte, Reporte, TEXTO_CERRADO, TIPOS_CRIADERO, TipoCriadero, aproximar, datosReporte, nombreTipo, sePuedeCambiar,
} from './reporte';

/**
 * Cambiar un reporte propio: el que aún está en el teléfono se cambia en la cola (sin conexión
 * también); el enviado, en el servidor, que es quien decide si todavía se puede.
 */
@Component({
  selector: 'app-editar-reporte',
  imports: [
    IconoCriadero, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonSpinner, IonTitle, IonToolbar,
    UiBanner, UiBoton, UiInterruptor, UiSkeleton,
  ],
  styleUrl: 'reportar.page.scss',
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start">
          <ion-button data-volver aria-label="Volver sin guardar" (click)="volver()"><ion-icon slot="icon-only" name="arrow-back-outline" aria-hidden="true" /></ion-button>
        </ion-buttons>
        <ion-title>Editar reporte</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="ui-pagina">
        @if (aviso()) { <ui-banner tono="alerta">{{ aviso() }}</ui-banner> }

        @if (bloqueo()) {
          <ui-banner tono="info">{{ bloqueo() }}</ui-banner>
          <button uiBoton variante="secundario" type="button" (click)="volver()">Volver</button>
        } @else if (listo()) {
          <section>
            <h2 id="titulo-tipo">¿Qué tiene agua acumulada?</h2>
            <div class="opciones" role="group" aria-labelledby="titulo-tipo">
              @for (t of tipos; track t.valor) {
                <button type="button" class="opcion" [attr.aria-pressed]="tipo() === t.valor" (click)="tipo.set(t.valor)">
                  <app-icono-criadero [tipo]="t.valor" />{{ t.texto }}
                </button>
              }
            </div>
          </section>

          <section class="ubicacion">
            <p class="medida" role="status">{{ zonaNueva() ? 'Zona nueva lista' : 'Se conserva la zona que ya tenía' }}</p>
            <button uiBoton variante="secundario" type="button" class="medir" [disabled]="midiendo()" (click)="medir()">
              @if (midiendo()) { <ion-spinner name="dots" aria-label="Buscando ubicación" /> } @else { Volver a medir }
            </button>
            @if (errorGps()) { <p class="ui-texto">{{ errorGps() }}</p> }
          </section>

          <button type="button" class="ui-pliegue" (click)="elegirCanton()">
            <span><strong>Cantón <span class="ui-opcional">(opcional)</span></strong><span class="detalle">{{ canton() ?? 'Sin elegir' }}</span></span>
            <ion-icon name="chevron-forward" aria-hidden="true" />
          </button>

          <section>
            <h2>Foto</h2>
            @if (tieneFoto()) {
              @if (fotoUrl()) { <img class="foto" [src]="fotoUrl()" alt="La foto de tu reporte" /> }
              <button uiBoton variante="secundario" type="button" (click)="quitarFoto()">Quitar la foto</button>
              <div class="ui-lista"><ui-interruptor titulo="No publicar mi foto" detalle="La foto no se usaría en nada público en el futuro" [(marcado)]="noPublicar" /></div>
            } @else {
              <p class="ui-texto ui-suave">{{ quitada() ? 'La foto se borrará al guardar.' : 'Este reporte no tiene foto.' }}</p>
            }
          </section>
        } @else if (error()) {
          <ui-banner [tono]="red.conectado() ? 'error' : 'sinred'" accion="Reintentar" (accionar)="cargar()">{{ error() }}</ui-banner>
        } @else {
          <div role="status" aria-label="Cargando el reporte"><ui-skeleton ancho="50%" /><ui-skeleton alto="160px" /></div>
        }
      </div>
    </ion-content>
    @if (listo() && !bloqueo()) {
      <ion-footer class="ion-no-border vt-pie">
        @if (!enCola && !red.conectado()) { <p class="falta ui-texto" role="status">Para guardar los cambios necesitas conexión.</p> }
        <button uiBoton principal type="button" [disabled]="guardando() || midiendo() || (!enCola && !red.conectado())" (click)="guardar()">
          @if (guardando()) { <ion-spinner name="dots" aria-label="Guardando" /> } @else { Guardar cambios }
        </button>
      </ion-footer>
    }
  `,
})
export class EditarReportePage implements OnDestroy {
  private readonly api = inject(ApiReportes);
  private readonly cola = inject(ColaInspecciones);
  private readonly sincronizador = inject(Sincronizador);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly hoja = inject(ActionSheetController);
  protected readonly red = inject(Red);
  private readonly ruta = inject(ActivatedRoute).snapshot;
  private readonly id = this.ruta.paramMap.get('id') ?? '';
  /** true: aún no sale del teléfono. */
  readonly enCola = !!this.ruta.data['enCola'];

  protected readonly tipos = TIPOS_CRIADERO;
  readonly tipo = signal<TipoCriadero | undefined>(undefined);
  readonly ubicacion = signal<Posicion | undefined>(undefined);
  readonly aproximada = signal(false);
  readonly zonaNueva = signal(false);
  readonly canton = signal<Canton | null>(null);
  readonly tieneFoto = signal(false);
  readonly fotoUrl = signal('');
  readonly quitada = signal(false);
  readonly noPublicar = signal(false);
  readonly listo = signal(false);
  /** Por qué no se puede editar. */
  readonly bloqueo = signal('');
  readonly aviso = signal('');
  readonly error = signal('');
  readonly errorGps = signal('');
  readonly midiendo = signal(false);
  readonly guardando = signal(false);
  private original?: Reporte;
  private pendiente?: Pendiente;

  constructor() {
    addIcons({ arrowBackOutline, chevronForward });
  }

  async ionViewWillEnter(): Promise<void> {
    this.aviso.set('');
    await this.cargar();
  }

  async cargar(): Promise<void> {
    this.listo.set(false);
    this.error.set('');
    this.bloqueo.set('');
    this.quitada.set(false);
    this.zonaNueva.set(false);
    this.errorGps.set('');
    this.soltarFoto();
    try {
      if (this.enCola) await this.cargarDeLaCola();
      else this.cargarDelServidor(await this.api.detalle(this.id));
    } catch (e) {
      this.error.set(puntuar(`No se puede cargar el reporte. ${mensajeError(e)}`));
    }
  }

  ngOnDestroy(): void {
    this.soltarFoto();
  }

  volver(): void {
    void this.router.navigateByUrl(this.enCola ? '/ciudadano/mis-reportes' : `/ciudadano/mis-reportes/${this.id}`);
  }

  async elegirCanton(): Promise<void> {
    const c = await pedirCanton(this.hoja, this.canton());
    if (c) this.canton.set(c);
  }

  async medir(): Promise<void> {
    this.midiendo.set(true);
    this.errorGps.set('');
    try {
      this.ubicacion.set(aproximar(await obtenerGps()));
      this.aproximada.set(false);
      this.zonaNueva.set(true);
    } catch (e) {
      this.errorGps.set(`No se pudo obtener la ubicación: ${motivoGps(e)}.`);
    } finally {
      this.midiendo.set(false);
    }
  }

  quitarFoto(): void {
    this.soltarFoto();
    this.tieneFoto.set(false);
    this.quitada.set(true);
  }

  async guardar(): Promise<void> {
    const tipo = this.tipo();
    const ubicacion = this.ubicacion();
    if (!tipo || !ubicacion || this.guardando() || !this.listo() || this.bloqueo()) return;
    this.guardando.set(true);
    this.aviso.set('');
    try {
      if (this.enCola) await this.guardarEnCola(tipo, ubicacion);
      else await this.guardarEnServidor(this.original!, tipo, ubicacion);
    } catch (e) {
      await this.fallo(e);
    } finally {
      this.guardando.set(false);
    }
  }

  private async cargarDeLaCola(): Promise<void> {
    const p = await this.cola.buscar(this.id);
    if (!p || p.usuario !== this.sesion.usuario()?.id || !esReporte(p.datos)) {
      this.bloqueo.set('Este reporte ya salió del teléfono. Búscalo en «Enviados».');
      return;
    }
    this.pendiente = p;
    const d = p.datos;
    this.rellenar(d.tipo_criadero, d.ubicacion, !!d.ubicacion_aproximada, d.canton, d.publicar_foto === false);
    const [f] = fotosDe(p);
    this.tieneFoto.set(!!f);
    if (f) this.fotoUrl.set(URL.createObjectURL(new Blob([f.bytes], { type: f.tipo })));
    this.listo.set(true);
  }

  private cargarDelServidor(r: Reporte): void {
    if (!sePuedeCambiar(r)) {
      this.bloqueo.set(`${TEXTO_CERRADO[r.estado!]} y ya no se puede cambiar.`);
      return;
    }
    this.original = r;
    this.rellenar(r.tipo_criadero, r.ubicacion, !!r.ubicacion_aproximada, r.canton, r.publicar_foto === false);
    this.tieneFoto.set(r.tiene_foto);
    if (r.tiene_foto) void this.cargarFoto(r.id);
    this.listo.set(true);
  }

  private rellenar(tipo: TipoCriadero, ubicacion: Posicion, aproximada: boolean, canton: Canton | undefined, noPublicar: boolean): void {
    this.tipo.set(tipo);
    this.ubicacion.set(ubicacion);
    this.aproximada.set(aproximada);
    this.canton.set(canton ?? null);
    this.noPublicar.set(noPublicar);
  }

  private async cargarFoto(id: string): Promise<void> {
    try {
      const url = URL.createObjectURL(await this.api.foto(id));
      if (this.quitada()) URL.revokeObjectURL(url);
      else this.fotoUrl.set(url);
    } catch {
      this.fotoUrl.set('');
    }
  }

  private async guardarEnCola(tipo: TipoCriadero, ubicacion: Posicion): Promise<void> {
    const p = this.pendiente!;
    const cambios = {
      nombre: nombreTipo(tipo),
      ubicacionAproximada: this.aproximada() ? p.ubicacionAproximada : undefined,
      fotos: this.quitada() ? [] : fotosDe(p),
      datos: datosReporte(this.id, tipo, ubicacion, {
        canton: this.canton(),
        ubicacionAproximada: this.aproximada(),
        publicarFoto: this.tieneFoto() && this.noPublicar() ? false : undefined,
      }),
    };
    if (await this.sincronizador.editar(this.id, cambios)) {
      await this.router.navigateByUrl('/ciudadano/mis-reportes');
      return;
    }
    // Salió mientras se editaba: el cambio va al servidor
    const actual = await this.api.detalle(this.id);
    if (!sePuedeCambiar(actual)) {
      this.bloqueo.set(`${TEXTO_CERRADO[actual.estado!]}; tu cambio no se guardó.`);
      return;
    }
    await this.guardarEnServidor(actual, tipo, ubicacion);
  }

  private async guardarEnServidor(original: Reporte, tipo: TipoCriadero, ubicacion: Posicion): Promise<void> {
    if (!this.red.conectado()) return;
    const canton = this.canton();
    const noPublicar = this.noPublicar();
    const cambiado =
      tipo !== original.tipo_criadero ||
      ubicacion.lat !== original.ubicacion.lat ||
      ubicacion.lng !== original.ubicacion.lng ||
      this.aproximada() !== !!original.ubicacion_aproximada ||
      (canton ?? undefined) !== original.canton ||
      (this.tieneFoto() && noPublicar !== (original.publicar_foto === false));
    if (cambiado) {
      const cuerpo: CuerpoReporte = {
        tipo_criadero: tipo,
        ubicacion,
        ...(canton && { canton }),
        ...((noPublicar || original.publicar_foto !== undefined) && { publicar_foto: !noPublicar }),
        ...(this.aproximada() && { ubicacion_aproximada: true }),
        ...(original.version && { version: original.version }),
      };
      await this.api.corregir(original.id, cuerpo);
    }
    if (this.quitada() && original.tiene_foto) await this.api.quitarFoto(original.id);
    await this.router.navigateByUrl(`/ciudadano/mis-reportes/${original.id}`);
  }

  /** 409: mientras se editaba lo atendieron, o cambió desde otro lado. Se muestra cómo quedó. */
  private async fallo(e: unknown): Promise<void> {
    if (!(e instanceof HttpErrorResponse && e.status === 409)) {
      this.aviso.set(puntuar(`No se pudo guardar. ${mensajeError(e)}`));
      return;
    }
    const estado = (e.error as { estado_actual?: EstadoReporte } | null)?.estado_actual;
    this.aviso.set(
      sePuedeCambiar({ estado })
        ? 'Este reporte cambió desde que lo abriste. Revísalo y guarda de nuevo.'
        : `${TEXTO_CERRADO[estado!]}; tu cambio no se guardó.`,
    );
    await this.cargar();
  }

  private soltarFoto(): void {
    if (this.fotoUrl()) URL.revokeObjectURL(this.fotoUrl());
    this.fotoUrl.set('');
  }
}
