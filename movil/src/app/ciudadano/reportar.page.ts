import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import type { Subscription } from 'rxjs';
import { ActionSheetController, Platform, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonSpinner, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { beakerOutline, cameraOutline, checkmarkCircleOutline, arrowBackOutline, createOutline, cubeOutline, discOutline, ellipseOutline, ellipsisHorizontal, flowerOutline, imageOutline, locationOutline, mapOutline, refreshOutline, removeOutline, warningOutline, waterOutline, wineOutline } from 'ionicons/icons';
import { ColaInspecciones, FotoGuardada } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Aviso } from '../componentes/aviso';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { Ajustes } from '../core/ajustes';
import { Preferencias } from '../core/preferencias';
import { Canton, CantonServicio } from '../core/canton';
import { Posicion } from '../core/geo';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { obtenerGps, tomarFoto } from '../inspeccion/dispositivo';
import { vibrarExito } from '../inspeccion/tacto';
import { UiFila, UiInterruptor, UiProgreso, UiTarjeta } from '../ui';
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
    Aviso, EtiquetaSimulado, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonSpinner, IonTitle, IonToolbar,
    UiFila, UiInterruptor, UiProgreso, UiTarjeta,
  ],
  styleUrl: '../inspeccion/inspeccion.page.scss',
  styles: `
    .zona { display: flex; align-items: center; gap: var(--espacio-4); }
    .zona svg { flex: none; width: 72px; height: 72px; }
    .zona .area { fill: var(--acento-fondo); stroke: var(--acento-texto); stroke-width: 2; stroke-dasharray: 6 4; }
    .zona .centro { fill: var(--acento-texto); }
    .zona p { margin: 0; line-height: 1.4; }
    .falta { margin: var(--espacio-2) var(--espacio-4); text-align: center; line-height: 1.4; }
    .avance { display: grid; gap: var(--espacio-2); margin-top: var(--espacio-2); }
    .avance p { margin: 0; }
    .paso { display: grid; gap: var(--espacio-3); }
    .paso h2 { margin: var(--espacio-3) 0 0; }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        @if (paso() > 1) {
          <ion-buttons slot="start">
            <ion-button (click)="atras()" aria-label="Paso anterior"><ion-icon slot="icon-only" name="arrow-back-outline" aria-hidden="true" /></ion-button>
          </ion-buttons>
        }
        <ion-title>Reportar criadero</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="vt-pagina">
        <div class="chips">
          <app-etiqueta-simulado />
          @if (completo()) {
            <span class="vt-chip vt-chip--bajo" role="status"><ion-icon name="checkmark-circle-outline" aria-hidden="true" />Listo para enviar</span>
          } @else if (conContenido()) {
            <span class="vt-chip" role="status"><ion-icon name="create-outline" aria-hidden="true" />Borrador guardado</span>
          }
        </div>
        <div class="avance">
          <ui-progreso [valor]="paso() / total" etiqueta="Avance del reporte" />
          <p class="vt-suave" role="status">Paso {{ paso() }} de {{ total }}</p>
        </div>

        @switch (paso()) {
          @case (1) {
            <div class="paso">
              <h2 id="titulo-tipo">¿Dónde hay agua acumulada?</h2>
              <div class="estados" role="group" aria-labelledby="titulo-tipo">
                @for (t of tipos; track t.valor) {
                  <button type="button" class="opcion" [attr.aria-pressed]="tipo() === t.valor" (click)="tipo.set(t.valor)">
                    <ion-icon [name]="icono[t.valor]" aria-hidden="true" />
                    {{ t.texto }}
                    <ion-icon class="marca" [name]="tipo() === t.valor ? 'checkmark-circle-outline' : 'ellipse-outline'" aria-hidden="true" />
                  </button>
                }
              </div>
            </div>
          }
          @case (2) {
            <div class="paso">
              <h2>Ubicación aproximada</h2>
              <div class="zona vt-tarjeta">
                <svg viewBox="0 0 72 72" aria-hidden="true">
                  <circle class="area" cx="36" cy="36" r="33" />
                  <circle class="centro" cx="36" cy="36" r="4" />
                </svg>
                <p>Se guarda una zona de unos 100 m alrededor de donde estás, no el punto exacto.</p>
              </div>
              <div class="ubicacion">
                <span class="vt-chip {{ ubicacion() ? 'vt-chip--bajo' : '' }}" role="status">
                  @if (buscando()) {
                    <ion-spinner name="dots" /> Buscando ubicación
                  } @else {
                    <ion-icon [name]="ubicacion() ? 'checkmark-circle-outline' : 'location-outline'" aria-hidden="true" />
                    {{ ubicacion() ? (origen() === 'GPS' ? 'Zona lista' : 'Ubicación aproximada') : 'Sin ubicación' }}
                  }
                </span>
                <ion-button fill="clear" (click)="ubicar()">
                  <ion-icon slot="start" name="refresh-outline" aria-hidden="true" />{{ ubicacion() ? 'Actualizar' : 'Reintentar' }}
                </ion-button>
              </div>
              @if (sinGps()) {
                <ui-tarjeta titulo="No pudimos obtener tu ubicación">
                  <p class="vt-suave">
                    Sin señal o en un lugar cerrado el GPS puede tardar. Puedes seguir con una ubicación aproximada: el reporte se guarda igual y
                    se marca como aproximado en este teléfono.
                  </p>
                  @if (errorGps()) { <app-aviso tipo="neutro" icono="location-outline" [texto]="errorGps()" /> }
                  @if (ultima(); as u) {
                    <ion-button expand="block" (click)="usarUltima()">Usar la última ubicación ({{ haceTexto(u) }})</ion-button>
                  }
                  <ion-button expand="block" fill="outline" (click)="usarCanton()">Elegir cantón</ion-button>
                </ui-tarjeta>
              }

              <h2>Cantón (opcional)</h2>
              <ui-tarjeta lista>
                <ui-fila icono="map-outline" titulo="Cantón" [valor]="canton() ?? 'Sin elegir'" enlace (click)="elegirCanton()" />
              </ui-tarjeta>

              <h2>Foto (opcional)</h2>
              @if (foto(); as f) {
                <ul class="fotos">
                  <li class="sola">
                    <img [src]="f.url" alt="Foto del criadero" />
                    <ion-button expand="block" fill="outline" (click)="quitarFoto()">Quitar</ion-button>
                  </li>
                </ul>
              } @else {
                <button type="button" class="sin-foto" (click)="fotografiar()">
                  <ion-icon name="camera-outline" aria-hidden="true" />Tomar foto
                </button>
              }
              <p class="vt-suave">Que no salgan personas, rostros ni placas.</p>
            </div>
          }
          @default {
            <div class="paso">
              <h2>Revisa y envía</h2>
              <ui-tarjeta lista>
                <ui-fila icono="camera-outline" titulo="Criadero" [valor]="tipo() ? nombre(tipo()!) : '—'" />
                <ui-fila icono="location-outline" titulo="Ubicación" [valor]="textoUbicacion(origen(), canton())" />
                <ui-fila icono="map-outline" titulo="Cantón" [valor]="canton() ?? 'Sin elegir'" />
                <ui-fila icono="image-outline" titulo="Foto" [valor]="foto() ? 'Con foto' : 'Sin foto'" />
              </ui-tarjeta>
              @if (foto()) {
                <ui-tarjeta>
                  <ui-interruptor titulo="No publicar mi foto" detalle="La foto no se usaría en nada público en el futuro" [(marcado)]="noPublicar" />
                  <p class="vt-suave">Quien revisa los reportes (supervisión) sí puede ver la foto para atenderlos.</p>
                </ui-tarjeta>
              }
              <p class="vt-suave">No pedimos tu nombre, teléfono ni dirección. Puedes borrar tus reportes cuando quieras desde «Mis reportes».</p>
            </div>
          }
        }
      </div>
      <div slot="fixed" class="vt-flotantes">
        @if (error()) { <app-aviso [texto]="error()" [cerrable]="true" (cerrar)="error.set('')" /> }
      </div>
    </ion-content>
    <ion-footer class="ion-no-border vt-pie">
      @if (falta()) { <p class="falta vt-suave" id="falta" role="status">{{ falta() }}</p> }
      @if (paso() < total) {
        <ion-button class="vt-principal" expand="block" (click)="siguiente()" [disabled]="!puedeSeguir()" [attr.aria-describedby]="falta() ? 'falta' : null">Siguiente</ion-button>
      } @else {
        <ion-button class="vt-principal" expand="block" (click)="enviar()" [disabled]="guardando() || !completo()" [attr.aria-describedby]="falta() ? 'falta' : null">
          @if (guardando()) { <ion-spinner name="dots" /> } @else { {{ envioAutomatico() ? 'Enviar reporte' : 'Guardar para enviar' }} }
        </ion-button>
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
  readonly icono: Record<TipoCriadero, string> = {
    LLANTA: 'disc-outline',
    TANQUE: 'cube-outline',
    RECIPIENTE: 'beaker-outline',
    MACETA_O_FLORERO: 'flower-outline',
    BOTELLA_O_LATA: 'wine-outline',
    CANALETA: 'remove-outline',
    OTRO: 'ellipsis-horizontal',
  };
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
    if (this.paso() === 1) return sinTipo ? 'Falta elegir dónde hay agua acumulada.' : '';
    if (this.paso() === 2) return sinUbicacion ? 'Falta tu ubicación.' : '';
    const partes = [sinTipo && 'elegir dónde hay agua acumulada', sinUbicacion && 'tu ubicación'].filter(Boolean);
    return partes.length ? `Falta ${partes.join(' y ')}.` : '';
  });
  readonly puedeSeguir = computed(() => (this.paso() === 1 ? !!this.tipo() : !!this.ubicacion()));

  constructor() {
    addIcons({ beakerOutline, cameraOutline, checkmarkCircleOutline, arrowBackOutline, createOutline, cubeOutline, discOutline, ellipseOutline, ellipsisHorizontal, flowerOutline, imageOutline, locationOutline, mapOutline, refreshOutline, removeOutline, warningOutline, waterOutline, wineOutline });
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
      this.errorGps.set(`No se pudo obtener la ubicación: ${mensajeError(e)}.`);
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
      return this.error.set(!tipo ? 'Elige dónde hay agua acumulada.' : 'Falta la ubicación: vuelve al paso 2 y toca «Reintentar».');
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
