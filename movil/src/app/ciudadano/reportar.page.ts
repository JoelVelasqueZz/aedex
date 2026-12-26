import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import type { Subscription } from 'rxjs';
import { ActionSheetController, Platform, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonSpinner, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline, cameraOutline, checkmarkOutline, chevronForward, locationOutline } from 'ionicons/icons';
import { ColaInspecciones, FotoGuardada } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Aviso } from '../componentes/aviso';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { PermisoDenegado } from '../componentes/permiso-denegado';
import { Ajustes } from '../core/ajustes';
import { Preferencias } from '../core/preferencias';
import { Canton, CantonServicio } from '../core/canton';
import { Posicion } from '../core/geo';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { obtenerGps, tomarFoto } from '../inspeccion/dispositivo';
import { vibrarExito } from '../inspeccion/tacto';
import { motivoGps, ubicacionNegada } from '../instalacion/medidor';
import { UiBoton, UiInterruptor, UiProgreso } from '../ui';
import { IconoCriadero } from './icono-criadero';
import { CENTROS_CANTON, ESPERA_GPS_MS, OrigenUbicacion, UbicacionGuardada, UltimaUbicacion, hace, textoUbicacion } from './ubicacion-aproximada';
import { pedirCanton } from './elegir-canton';
import { OBJETO_REPORTE, TIPOS_CRIADERO, TipoCriadero, aproximar, datosReporte, nombreTipo } from './reporte';

interface FotoVista extends FotoGuardada {
  url: string;
}

export const TOTAL_PASOS = 3;

/** Reportar un criadero en tres pasos: dónde hay agua, dónde está, revisar y enviar. */
@Component({
  selector: 'app-reportar',
  imports: [
    PermisoDenegado,
    Aviso, EtiquetaSimulado, IconoCriadero, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonSpinner, IonTitle, IonToolbar,
    UiBoton, UiInterruptor, UiProgreso,
  ],
  styleUrl: 'reportar.page.scss',
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        @if (paso() > 1) {
          <ion-buttons slot="start">
            <ion-button data-volver (click)="atras()" aria-label="Paso anterior"><ion-icon slot="icon-only" name="arrow-back-outline" aria-hidden="true" /></ion-button>
          </ion-buttons>
        }
        <ion-title>Reportar</ion-title>
      </ion-toolbar>
    </ion-header>
    @if (error()) { <app-aviso [texto]="error()" (cerrar)="error.set('')" /> }
    <ion-content>
      <div class="ui-pagina">
        <section class="avance">
          <ui-progreso [valor]="paso() / total" etiqueta="Avance del reporte" />
          <div><p class="ui-texto ui-suave" role="status">Paso {{ paso() }} de {{ total }}</p><app-etiqueta-simulado /></div>
          <h1 id="titulo-paso">{{ titulos[paso() - 1] }}</h1>
        </section>

        @switch (paso()) {
          @case (1) {
            <div class="opciones" role="group" aria-labelledby="titulo-paso">
              @for (t of tipos; track t.valor) {
                <button type="button" class="opcion" [attr.aria-pressed]="tipo() === t.valor" (click)="tipo.set(t.valor)">
                  <app-icono-criadero [tipo]="t.valor" />{{ t.texto }}
                </button>
              }
            </div>
          }
          @case (2) {
            <section class="ubicacion">
              @if (negada() && !ubicacion()) {
                <app-permiso-denegado role="status" permiso="zona" enFormulario (ahoraNo)="ubicar()" />
              } @else {
                <p class="medida" role="status" [class.bien]="ubicacion() && !buscando()">
                  @if (buscando()) {
                    <ion-spinner name="dots" aria-hidden="true" />Buscando ubicación
                  } @else {
                    <ion-icon [name]="ubicacion() ? 'checkmark-outline' : 'location-outline'" aria-hidden="true" />{{ ubicacion() ? (origen() === 'GPS' ? 'Zona lista' : 'Ubicación aproximada') : 'Sin ubicación' }}
                  }
                </p>
                <button uiBoton variante="secundario" type="button" class="medir" (click)="ubicar()">{{ ubicacion() ? 'Actualizar' : 'Reintentar' }}</button>
                @if (errorGps()) { <p class="ui-texto motivo">{{ errorGps() }}</p> }
              }
              @if (sinGps()) {
                <div class="otras">
                  <p class="ui-texto">{{ errorGps() ? '' : 'Bajo techo o sin señal, el GPS puede tardar. ' }}Puedes seguir con una ubicación aproximada; el reporte lo dirá.</p>
                  @if (ultima(); as u) {
                    <button uiBoton variante="secundario" type="button" (click)="usarUltima()">Usar la última ({{ haceTexto(u) }})</button>
                  }
                  <button uiBoton variante="secundario" type="button" (click)="usarCanton()">Usar el centro de mi cantón</button>
                </div>
              }
              <p class="ui-texto ui-suave">Se guarda una zona de unos 100&nbsp;m, no el punto exacto.</p>
            </section>

            <section>
              <h2 id="titulo-foto">Foto <span class="ui-opcional">(opcional)</span></h2>
              <p class="ui-texto ui-suave">Que no salgan personas, rostros ni placas.</p>
              @if (foto(); as f) {
                <img class="foto" [src]="f.url" alt="Foto del criadero" />
                <button uiBoton variante="secundario" type="button" (click)="quitarFoto()">Quitar la foto</button>
              } @else {
                <button uiBoton variante="secundario" type="button" (click)="fotografiar()"><ion-icon name="camera-outline" aria-hidden="true" />Tomar foto</button>
              }
            </section>

            <button type="button" class="ui-pliegue" (click)="elegirCanton()">
              <span><strong>Cantón <span class="ui-opcional">(opcional)</span></strong><span class="detalle">{{ canton() ?? 'Sin elegir' }}</span></span>
              <ion-icon name="chevron-forward" aria-hidden="true" />
            </button>
          }
          @default {
            <section>
              <dl class="resumen">
                <div><dt>Criadero</dt><dd>{{ tipo() ? nombre(tipo()!) : 'Sin elegir' }}</dd></div>
                <div><dt>Ubicación</dt><dd>{{ ubicacion() ? textoUbicacion(origen(), canton()) : 'Sin ubicación' }}</dd></div>
                <div><dt>Cantón</dt><dd>{{ canton() ?? 'Sin elegir' }}</dd></div>
                <div><dt>Foto</dt><dd>{{ foto() ? 'Con foto' : 'Sin foto' }}</dd></div>
              </dl>
            </section>
            @if (foto()) {
              <section>
                <div class="ui-lista"><ui-interruptor titulo="No publicar mi foto" detalle="La foto no se usaría en nada público en el futuro" [(marcado)]="noPublicar" /></div>
                <p class="ui-texto ui-suave">Quien revisa los reportes (supervisión) sí puede ver la foto para atenderlos.</p>
              </section>
            }
            <p class="ui-texto ui-suave">El reporte no pide tu nombre, teléfono ni dirección. Puedes anular un reporte mientras no se haya atendido: se borra su foto y deja de contar. Puedes borrar todos tus reportes, o tu cuenta, cuando quieras.</p>
          }
        }
      </div>
    </ion-content>
    <ion-footer class="ion-no-border vt-pie">
      @if (falta()) {
        <p class="falta ui-texto" id="falta" role="status">{{ falta() }}</p>
      } @else if (conContenido()) {
        <p class="guardado" role="status">Borrador guardado en este teléfono</p>
      }
      @if (paso() < total) {
        <button uiBoton principal type="button" (click)="siguiente()" [disabled]="!puedeSeguir()" [attr.aria-describedby]="falta() ? 'falta' : null">Siguiente</button>
      } @else {
        <button uiBoton principal type="button" (click)="enviar()" [disabled]="guardando() || !completo()" [attr.aria-describedby]="falta() ? 'falta' : null">
          @if (guardando()) { <ion-spinner name="dots" aria-label="Guardando" /> } @else { {{ envioAutomatico() ? 'Enviar reporte' : 'Guardar para enviar' }} }
        </button>
      }
    </ion-footer>
  `,
})
export class ReportarPage {
  private readonly cola = inject(ColaInspecciones);
  private readonly sincronizador = inject(Sincronizador);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly hoja = inject(ActionSheetController);
  private readonly cantones = inject(CantonServicio);

  readonly tipos = TIPOS_CRIADERO;
  readonly titulos = ['¿Qué tiene agua acumulada?', '¿Dónde está?', 'Revisa y envía'];
  readonly total = TOTAL_PASOS;
  readonly nombre = nombreTipo;
  readonly envioAutomatico = inject(Ajustes).envioAutomatico;
  readonly paso = signal(1);
  readonly tipo = signal<TipoCriadero | undefined>(undefined);
  readonly foto = signal<FotoVista | undefined>(undefined);
  /** Ya redondeada: la exacta no se conserva. */
  readonly ubicacion = signal<Posicion | undefined>(undefined);
  /** Opcional; arranca con el cantón que la persona eligió en Inicio. */
  readonly canton = signal<Canton | null>(null);
  private readonly preferencias = inject(Preferencias);
  private readonly plataforma = inject(Platform);
  private atrasTelefono?: Subscription;
  readonly noPublicar = signal(this.preferencias.noPublicarFoto());
  readonly buscando = signal(false);
  readonly errorGps = signal('');
  readonly negada = signal(false);
  /** De dónde salió la ubicación: solo «GPS» es una medición; las otras son aproximadas. */
  readonly origen = signal<OrigenUbicacion | undefined>(undefined);
  /** El GPS tarda o falló: se ofrecen alternativas sin dejar de intentar. */
  readonly tardando = signal(false);
  readonly ultima = signal<UbicacionGuardada | null>(null);
  readonly sinGps = computed(() => this.tardando() && this.origen() !== 'GPS');
  readonly textoUbicacion = textoUbicacion;
  readonly haceTexto = (u: UbicacionGuardada) => hace(u.t);
  private readonly ultimaUbicacion = inject(UltimaUbicacion);
  private intento = 0;
  private temporizador?: ReturnType<typeof setTimeout>;
  readonly error = signal('');
  readonly guardando = signal(false);
  /** Solo entonces se autoguarda: antes, el formulario vacío pisaría el borrador. */
  private readonly listo = signal(false);
  readonly conContenido = computed(() => !!this.tipo() || !!this.foto());
  readonly completo = computed(() => !!this.tipo() && !!this.ubicacion());
  /** Qué falta, según el paso: en el último, todo lo que impide enviar. */
  readonly falta = computed(() => {
    const sinTipo = !this.tipo();
    const sinUbicacion = !this.ubicacion();
    if (this.paso() === 1) return sinTipo ? 'Falta elegir qué tiene agua acumulada.' : '';
    if (this.paso() === 2) return sinUbicacion ? 'Falta tu ubicación.' : '';
    const partes = [sinTipo && 'elegir qué tiene agua acumulada', sinUbicacion && 'tu ubicación'].filter(Boolean);
    return partes.length ? `Falta ${partes.join(' y ')}.` : '';
  });
  readonly puedeSeguir = computed(() => (this.paso() === 1 ? !!this.tipo() : !!this.ubicacion()));

  constructor() {
    addIcons({ arrowBackOutline, cameraOutline, checkmarkOutline, chevronForward, locationOutline });
    effect(() => {
      const tipo = this.tipo();
      const foto = this.foto();
      if (this.listo()) untracked(() => void this.autoguardar(tipo, foto));
    });
  }

  async ionViewWillEnter(): Promise<void> {
    // El botón atrás del teléfono retrocede un paso; solo en el primero sale de la pantalla
    this.atrasTelefono?.unsubscribe();
    this.atrasTelefono = this.plataforma.backButton.subscribeWithPriority(10, (seguir) => {
      if (this.paso() > 1) this.atras();
      else seguir();
    });
    this.limpiar();
    await this.cantones.cargar();
    this.canton.set(this.cantones.elegido());
    const usuario = this.sesion.usuario();
    const borrador = usuario && (await this.cola.buscarBorrador(usuario.id, OBJETO_REPORTE));
    if (borrador) {
      this.tipo.set(borrador.tipoCriadero);
      const [f] = borrador.fotos;
      if (f) this.foto.set({ ...f, url: URL.createObjectURL(new Blob([f.bytes], { type: f.tipo })) });
    }
    this.listo.set(true);
    this.ultima.set(await this.ultimaUbicacion.leer());
    await this.ubicar();
  }

  ionViewWillLeave(): void {
    // Lo último que se tocó quizá no llegó a autoguardarse
    if (this.listo()) void this.autoguardar(this.tipo(), this.foto());
    clearTimeout(this.temporizador);
    this.atrasTelefono?.unsubscribe();
    this.atrasTelefono = undefined;
    this.listo.set(false);
  }

  siguiente(): void {
    if (this.puedeSeguir()) this.paso.update((p) => Math.min(TOTAL_PASOS, p + 1));
  }

  atras(): void {
    this.paso.update((p) => Math.max(1, p - 1));
  }

  async elegirCanton(): Promise<void> {
    const c = await pedirCanton(this.hoja, this.canton());
    if (c) this.canton.set(c);
  }

  /**
   * Busca el GPS. «Reintentar» nunca queda bloqueado: un nuevo intento reemplaza al anterior. Si en
   * unos 12 s no hay ubicación, ofrece la última conocida o el cantón, y sigue esperando al GPS.
   */
  async ubicar(): Promise<void> {
    const n = ++this.intento;
    clearTimeout(this.temporizador);
    this.buscando.set(true);
    this.tardando.set(false);
    this.errorGps.set('');
    this.negada.set(false);
    this.temporizador = setTimeout(() => {
      if (n === this.intento) this.tardando.set(true);
    }, ESPERA_GPS_MS);
    try {
      const gps = await obtenerGps();
      if (n !== this.intento) return;
      this.ubicacion.set(aproximar(gps));
      this.origen.set('GPS');
      this.tardando.set(false);
      void this.ultimaUbicacion.guardar(gps).then(async () => this.ultima.set(await this.ultimaUbicacion.leer()), () => undefined);
    } catch (e) {
      if (n !== this.intento) return;
      this.negada.set(ubicacionNegada(e));
      this.errorGps.set(`No se pudo obtener la ubicación: ${motivoGps(e)}.`);
      this.tardando.set(true);
    } finally {
      if (n === this.intento) {
        clearTimeout(this.temporizador);
        this.buscando.set(false);
      }
    }
  }

  usarUltima(): void {
    const u = this.ultima();
    if (!u) return;
    this.ubicacion.set(aproximar(u.pos));
    this.origen.set('ULTIMA');
  }

  async usarCanton(): Promise<void> {
    const c = await pedirCanton(this.hoja, this.canton());
    if (!c) return;
    this.canton.set(c);
    this.ubicacion.set(CENTROS_CANTON[c]);
    this.origen.set('CANTON');
  }

  async fotografiar(): Promise<void> {
    try {
      const foto = await tomarFoto();
      this.foto.set({ bytes: await foto.arrayBuffer(), tipo: foto.type, url: URL.createObjectURL(foto) });
    } catch (e) {
      const mensaje = mensajeError(e);
      if (!/cancel/i.test(mensaje)) this.error.set(`No se pudo usar la foto. ${mensaje}`);
    }
  }

  quitarFoto(): void {
    const f = this.foto();
    if (f) URL.revokeObjectURL(f.url);
    this.foto.set(undefined);
    this.noPublicar.set(this.preferencias.noPublicarFoto());
  }

  /** El tercer paso ya es la confirmación: se envía a la primera, y se sale sin esperar al envío. */
  async enviar(): Promise<void> {
    this.error.set('');
    const tipo = this.tipo();
    const ubicacion = this.ubicacion();
    const usuario = this.sesion.usuario();
    if (!tipo || !ubicacion) {
      return this.error.set(!tipo ? 'Elige qué tiene agua acumulada.' : 'Falta la ubicación: vuelve al paso 2 y toca «Reintentar».');
    }
    if (!usuario || this.guardando()) return;

    this.guardando.set(true);
    try {
      this.listo.set(false); // que un autoguardado tardío no resucite el borrador
      const id = crypto.randomUUID();
      await this.cola.agregar({
        id,
        usuario: usuario.id,
        nombre: nombreTipo(tipo),
        creado: Date.now(),
        ubicacionAproximada: (['ULTIMA', 'CANTON'] as const).find((o) => o === this.origen()),
        datos: datosReporte(id, tipo, ubicacion, {
          canton: this.canton(),
          ubicacionAproximada: this.origen() === 'ULTIMA' || this.origen() === 'CANTON',
          publicarFoto: this.foto() && this.noPublicar() ? false : undefined,
        }),
        fotos: this.fotosGuardadas(this.foto()),
      });
      await this.cola.quitarBorrador(usuario.id, OBJETO_REPORTE);
      // Sin esperar: la franja de estado cuenta cómo va
      void this.sincronizador.sincronizar();
      void vibrarExito();
      this.limpiar();
      await this.router.navigateByUrl('/ciudadano/mis-reportes');
    } catch (e) {
      this.listo.set(true);
      this.error.set(`No se pudo guardar. ${mensajeError(e)}`);
    } finally {
      this.guardando.set(false);
    }
  }

  private fotosGuardadas(f: FotoVista | undefined): FotoGuardada[] {
    return f ? [{ bytes: f.bytes, tipo: f.tipo }] : [];
  }

  private async autoguardar(tipo: TipoCriadero | undefined, foto: FotoVista | undefined): Promise<void> {
    const usuario = this.sesion.usuario();
    if (!usuario) return;
    try {
      if (!tipo && !foto) return await this.cola.quitarBorrador(usuario.id, OBJETO_REPORTE);
      await this.cola.guardarBorrador({
        usuario: usuario.id, objetoId: OBJETO_REPORTE, nombre: tipo ? nombreTipo(tipo) : 'Reporte', actualizado: Date.now(),
        canal: 'MANUAL', huevos: null, observaciones: '', tipoCriadero: tipo, fotos: this.fotosGuardadas(foto),
      });
    } catch (e) {
      this.error.set(`No se pudo guardar el borrador. ${mensajeError(e)}`);
    }
  }

  private limpiar(): void {
    this.listo.set(false);
    this.paso.set(1);
    this.tipo.set(undefined);
    this.quitarFoto();
    this.intento++;
    clearTimeout(this.temporizador);
    this.ubicacion.set(undefined);
    this.origen.set(undefined);
    this.tardando.set(false);
    this.buscando.set(false);
    this.canton.set(null);
    this.error.set('');
    this.guardando.set(false);
  }
}
