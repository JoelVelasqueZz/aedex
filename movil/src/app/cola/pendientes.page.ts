import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, chevronDown, chevronForward } from 'ionicons/icons';
import { AyudaInstalar } from '../componentes/ayuda-instalar';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { Simulado } from '../core/simulado';
import { Demo } from '../core/demo/demo';
import { Sesion } from '../core/sesion';
import { BorradorGuardado, ColaInspecciones, esInspeccion, esInstalacion, esReporte, Enviada, Pendiente, fotosDe } from './cola';
import { motivoEspera } from './espera';
import { Sincronizador } from './sincronizador';
import { UiBoton, UiSkeleton, UiVacio } from '../ui';
import { enPalabras, porDistancia } from '../core/mensajes';
import { Nombres, Rotulo } from '../core/nombres';
import { Red } from '../core/red';
import { Trampas, nombreGuardado, sinCodigo } from '../core/trampas';
import { Visitas } from '../core/visitas';

/** Lo que falta enviar, por qué y si la persona debe hacer algo. Rojo solo en lo que pide una acción. */
@Component({
  selector: 'app-pendientes',
  imports: [AyudaInstalar, DatePipe, EtiquetaSimulado, IonContent, IonIcon, IonSpinner, NgTemplateOutlet, UiBoton, UiSkeleton, UiVacio],
  styles: `
    h2, p { margin: 0; }
    .ui-pagina { gap: var(--espacio-6); }
    section { display: grid; grid-template-columns: minmax(0, 1fr); }
    h2 { display: flex; align-items: center; gap: var(--espacio-2); font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); }
    h2 ion-icon { flex: none; font-size: var(--icono); }
    .urge h2 { color: var(--peligro-texto); }
    .porque { margin-top: var(--espacio-1); }
    .enviar { margin-top: var(--espacio-4); }
    ul:not(.simple) > li { padding: var(--espacio-3) 0 var(--espacio-1); border-bottom: 1px solid var(--borde); }
    .nombre { display: block; font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); color: var(--titulo); overflow-wrap: anywhere; }
    .codigo { display: block; font-size: var(--letra-detalle); line-height: 1.4; color: var(--suave); overflow-wrap: anywhere; }
    .motivo { margin-top: var(--espacio-1); }
    .fecha { font-size: var(--letra-detalle); line-height: 1.4; color: var(--suave); padding-bottom: var(--espacio-2); }
    .acciones { display: flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-2); padding-bottom: var(--espacio-2); }
    .acciones [variante=texto]:first-child { margin-inline-start: calc(-1 * var(--espacio-3)); }
    .carga { display: grid; gap: var(--espacio-4); }
  `,
  template: `
    <ion-content>
      <header class="ui-cabecera"><h1>Cola</h1></header>
      <div class="ui-pagina">
        @if (!cargado()) {
          <div class="carga" role="status" aria-label="Cargando la cola"><ui-skeleton ancho="40%" /><ui-skeleton ancho="70%" /><ui-skeleton ancho="55%" /></div>
        } @else {
          @if (demo.datos()) { <app-etiqueta-simulado /> }
          @if (sincronizador.pendientes() > 0) { <app-ayuda-instalar conPendientes /> }

          @if (atencion().length) {
            <section class="urge">
              <h2><ion-icon name="alert-circle-outline" aria-hidden="true" />Necesita tu atención</h2>
              <ul class="ui-filas">
                @for (p of atencion(); track p.id) {
                  <li>
                    <ng-container [ngTemplateOutlet]="cual" [ngTemplateOutletContext]="{ $implicit: rotuloDe(p) }" />
                    <p class="ui-texto motivo">{{ enPalabras(p.motivo ?? 'No se aceptó.') }}</p>
                    @if (porDistancia(p.motivo)) {
                      <p class="ui-texto motivo">Vuelve a la ovitrampa y, junto a ella, toca «Corregir» para tomar tu ubicación de nuevo. El conteo y las fotos se conservan.</p>
                    }
                    <ng-container [ngTemplateOutlet]="cuando" [ngTemplateOutletContext]="{ $implicit: p }" />
                    <div class="acciones">
                      @if (instalacion(p)) {
                        <button uiBoton variante="secundario" type="button" (click)="volverAMedir(p)">Volver a medir</button>
                      } @else {
                        <button uiBoton variante="secundario" type="button" (click)="corregir(p)">Corregir</button>
                      }
                      @if (!porDistancia(p.motivo)) {
                        <button uiBoton variante="texto" type="button" (click)="reintentar(p)">Reintentar</button>
                      }
                      <button uiBoton variante="texto" type="button" (click)="descartar(p)">Descartar</button>
                    </div>
                  </li>
                }
              </ul>
            </section>
          }

          @if (porEnviar().length) {
            <section>
              <h2>Por enviar</h2>
              @if (espera()) { <p class="ui-texto porque" role="status">{{ espera() }}</p> }
              @if (puedeEnviar()) {
                <button uiBoton principal class="enviar" type="button" [variante]="red.conectado() ? 'primario' : 'secundario'" (click)="sincronizar()" [disabled]="sincronizador.enviando()">
                  @if (sincronizador.enviando()) { <ion-spinner name="dots" aria-label="Enviando" /> } @else { {{ red.conectado() ? 'Enviar ahora' : 'Reintentar' }} }
                </button>
              }
              <ul class="ui-filas">
                @for (p of porEnviar(); track p.id) {
                  <li>
                    <ng-container [ngTemplateOutlet]="cual" [ngTemplateOutletContext]="{ $implicit: rotuloDe(p) }" />
                    @if (sincronizador.esperaRol(p)) {
                      <p class="ui-texto motivo">{{ esReporte(p.datos) ? 'Es un reporte ciudadano. Se enviará solo si tu cuenta vuelve a ciudadanía.' : 'Solo la envía un técnico. Se enviará sola si vuelves a tener ese rol.' }}</p>
                    } @else if (sinCodigo(titulo(p))) {
                      <p class="ui-texto motivo">Recibirá su código al enviarla.</p>
                    }
                    <ng-container [ngTemplateOutlet]="cuando" [ngTemplateOutletContext]="{ $implicit: p }" />
                  </li>
                }
              </ul>
            </section>
          }

          @if (borradores().length) {
            <section>
              <h2>Borradores</h2>
              <ul class="ui-filas">
                @for (b of borradores(); track b.objetoId) {
                  <li>
                    <ng-container [ngTemplateOutlet]="cual" [ngTemplateOutletContext]="{ $implicit: rotulo(b.nombre, b.objetoId) }" />
                    <p class="fecha">Sin terminar, del {{ b.actualizado | date: 'dd/MM, HH:mm' }}</p>
                    <div class="acciones">
                      <button uiBoton variante="secundario" type="button" (click)="continuar(b)">Continuar</button>
                      <button uiBoton variante="texto" type="button" (click)="descartarBorrador(b)">Descartar</button>
                    </div>
                  </li>
                }
              </ul>
            </section>
          }

          @if (vacio()) {
            <ui-vacio ilustracion="cola" titulo="Nada por enviar" texto="Lo que empieces o no pueda salir se quedará aquí." />
          }

          <section>
            @if (enviadas().length) {
              <button type="button" class="ui-pliegue" [attr.aria-expanded]="verEnviadas()" aria-controls="enviadas" (click)="abiertas.set(!verEnviadas())">
                <span><strong>Enviadas</strong><span class="detalle">{{ enviadas().length === 1 ? 'La última' : 'Las últimas ' + enviadas().length }}</span></span>
                <ion-icon name="chevron-down" aria-hidden="true" />
              </button>
              @if (verEnviadas()) {
                <ul id="enviadas" class="ui-filas simple ui-abre">
                  @for (e of enviadas(); track e.id) {
                    <li class="ui-linea"><span><ng-container [ngTemplateOutlet]="cual" [ngTemplateOutletContext]="{ $implicit: rotulo(e.nombre) }" /></span><span class="dato">{{ e.enviado | date: 'dd/MM, HH:mm' }}</span></li>
                  }
                </ul>
              }
            }
            <button type="button" class="ui-pliegue" (click)="irHistorial()"><strong>Historial y mis números</strong><ion-icon name="chevron-forward" aria-hidden="true" /></button>
          </section>
        }
      </div>
    </ion-content>

    <ng-template #cual let-r><strong class="nombre">{{ r.nombre }}</strong>@if (r.codigo) { <span class="codigo">{{ r.codigo }}</span> }</ng-template>
    <ng-template #cuando let-p><p class="fecha">{{ p.creado | date: 'dd/MM, HH:mm' }}{{ detalle(p) }}</p></ng-template>
  `,
})
export class PendientesPage {
  readonly sincronizador = inject(Sincronizador);
  private readonly alertas = inject(AlertController);
  readonly demo = inject(Demo);
  private readonly visitas = inject(Visitas);
  readonly lista = signal<Pendiente[]>([]);
  readonly borradores = signal<BorradorGuardado[]>([]);
  readonly enviadas = signal<Enviada[]>([]);
  readonly vacio = computed(() => !this.lista().length && !this.borradores().length);
  readonly atencion = computed(() => this.lista().filter((p) => p.estado === 'rechazada'));
  readonly porEnviar = computed(() => this.lista().filter((p) => p.estado !== 'rechazada'));
  protected readonly esReporte = esReporte;
  readonly puedeEnviar = computed(() => this.porEnviar().some((p) => !this.sincronizador.esperaRol(p)));
  /** Por qué no han salido todavía y si hace falta hacer algo. */
  readonly espera = motivoEspera(this.puedeEnviar);
  /** Plegadas, salvo que no haya otra cosa que ver. */
  readonly abiertas = signal<boolean | null>(null);
  readonly verEnviadas = computed(() => this.abiertas() ?? this.vacio());
  protected readonly red = inject(Red);
  protected readonly enPalabras = enPalabras;
  protected readonly porDistancia = porDistancia;
  private readonly cola = inject(ColaInspecciones);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly trampas = inject(Trampas);
  readonly cargado = signal(false);
  protected readonly sinCodigo = sinCodigo;
  /** Código de cada ovitrampa que el teléfono ya conoce. */
  private readonly codigos = signal<ReadonlyMap<string, string>>(new Map());

  constructor() {
    addIcons({ alertCircleOutline, chevronDown, chevronForward });
    // Se refresca cuando el envío en segundo plano cambia los contadores
    effect(() => {
      this.sincronizador.pendientes();
      this.sincronizador.rechazadas();
      this.sincronizador.ultimoEnvio();
      untracked(() => void this.cargar());
    });
  }

  async ionViewWillEnter(): Promise<void> {
    await this.cargar();
  }

  irHistorial(): void {
    void this.router.navigateByUrl('/historial');
  }

  private async cargar(): Promise<void> {
    this.rotular.set(await this.nombres.leer());
    this.codigos.set(new Map((await this.trampas.conocidas()).flatMap((t) => (t.nombre ? [[t.objeto_id.toLowerCase(), t.nombre] as const] : []))));
    this.lista.set(await this.sincronizador.propias());
    const usuario = this.sesion.usuario()?.id;
    this.borradores.set(usuario ? await this.cola.borradores(usuario) : []);
    this.enviadas.set(usuario ? (await this.cola.enviadas(usuario)).slice(0, 10) : []);
    this.cargado.set(true);
  }

  private readonly simulado = inject(Simulado);

  legible(nombre: string, objetoId?: string): string {
    return this.simulado.codigo(nombreGuardado(nombre, objetoId && this.codigos().get(objetoId.toLowerCase())));
  }

  private readonly nombres = inject(Nombres);
  private readonly rotular = signal<(codigo: string) => Rotulo>((nombre) => ({ nombre, codigo: '' }));

  /** Para leer: el lugar y, debajo, el código. «Instalación de» se conserva delante. */
  rotulo(nombre: string, objetoId?: string): Rotulo {
    const [, que, codigo] = /^(Instalación de )?(.*)$/s.exec(nombreGuardado(nombre, objetoId && this.codigos().get(objetoId.toLowerCase())))!;
    const r = this.rotular()(codigo);
    return { ...r, nombre: (que ?? '') + r.nombre };
  }

  rotuloDe(p: Pendiente): Rotulo {
    return this.rotulo(p.nombre, 'objeto_id' in p.datos ? p.datos.objeto_id : undefined);
  }

  titulo(p: Pendiente): string {
    return this.legible(p.nombre, 'objeto_id' in p.datos ? p.datos.objeto_id : undefined);
  }

  instalacion(p: Pendiente): boolean {
    return esInstalacion(p.datos);
  }

  /** Una instalación no lleva fotos: no se cuentan. */
  detalle(p: Pendiente): string {
    const fotos = esInstalacion(p.datos) ? '' : this.cuantasFotos(p);
    return fotos && `, ${fotos}`;
  }

  /** La rechazada sigue en la cola hasta que se guarde la medición nueva, que la reemplaza. */
  async volverAMedir(p: Pendiente): Promise<void> {
    if (!esInstalacion(p.datos)) return;
    await this.router.navigate(['/instalacion', p.datos.objeto_id], {
      queryParams: { firma: p.datos.firma, nombre: this.titulo(p).replace(/^Instalación de /, '') },
    });
  }

  cuantasFotos(p: Pendiente): string {
    const n = fotosDe(p).length;
    return n === 0 ? '' : n === 1 ? '1 foto' : `${n} fotos`;
  }

  async continuar(b: BorradorGuardado): Promise<void> {
    await this.router.navigate(['/inspeccion', b.objetoId], { queryParams: { canal: b.canal, firma: b.firma } });
  }

  async corregir(p: Pendiente): Promise<void> {
    // Solo cabe un borrador por trampa: antes de pisar uno, se pregunta
    if (!esInspeccion(p.datos)) return; // reportes e instalaciones tienen su propia pantalla
    const previo = await this.cola.buscarBorrador(p.usuario, p.datos.objeto_id);
    if (previo && !(await this.confirmarDescarte(`Hay un borrador de ${this.rotuloDe(p).nombre} que se reemplazará por la rechazada.`))) return;
    await this.visitas.quitar(p.usuario, p.id);
    await this.sincronizador.corregir(p.id);
    const b = await this.cola.buscarBorrador(p.usuario, p.datos.objeto_id);
    if (b) await this.continuar(b);
  }

  async descartarBorrador(b: BorradorGuardado): Promise<void> {
    if (!(await this.confirmarDescarte(`Se borrará el borrador de ${this.rotulo(b.nombre, b.objetoId).nombre} y sus fotos.`))) return;
    await this.cola.quitarBorrador(b.usuario, b.objetoId);
    await this.cargar();
  }

  /** A mano envía aunque el ajuste diga «Solo con Wi-Fi». */
  async sincronizar(): Promise<void> {
    await this.sincronizador.sincronizar({ forzar: true });
    await this.cargar();
  }

  async reintentar(p: Pendiente): Promise<void> {
    await this.sincronizador.reintentar(p.id);
    await this.cargar();
  }

  async descartar(p: Pendiente): Promise<void> {
    const mensaje = esInstalacion(p.datos)
      ? `Se borrará del teléfono: ${this.rotuloDe(p).nombre}. La ovitrampa seguirá sin instalar.`
      : `Se borrará la inspección de ${this.rotuloDe(p).nombre} y sus fotos.`;
    if (!(await this.confirmarDescarte(mensaje))) return;
    await this.visitas.quitar(p.usuario, p.id);
    await this.sincronizador.descartar(p.id);
    await this.cargar();
  }

  private async confirmarDescarte(mensaje: string): Promise<boolean> {
    const alerta = await this.alertas.create({
      header: 'Descartar',
      message: `${mensaje} No se puede deshacer.`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Descartar', role: 'destructive' }],
    });
    await alerta.present();
    return (await alerta.onDidDismiss()).role === 'destructive';
  }
}
