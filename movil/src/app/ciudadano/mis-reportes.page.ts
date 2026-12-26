import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline } from 'ionicons/icons';
import { HttpErrorResponse } from '@angular/common/http';
import { BorradorGuardado, ColaInspecciones, Pendiente } from '../cola/cola';
import { motivoEspera } from '../cola/espera';
import { Sincronizador } from '../cola/sincronizador';
import { Red } from '../core/red';
import { Aviso } from '../componentes/aviso';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { enPalabras, mensajeError, puntuar } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { ApiReportes } from './api-reportes';
import { UiBanner, UiBoton, UiSkeleton, UiVacio } from '../ui';
import { obtenerGps } from '../inspeccion/dispositivo';
import { pedirCorreccion, cuerpoCorreccion } from './corregir';
import { OBJETO_REPORTE, Reporte, TEXTO_ESTADO, TEXTO_MOTIVO, aproximar, nombreTipo, pasosDeEstado } from './reporte';

@Component({
  selector: 'app-mis-reportes',
  imports: [Aviso, DatePipe, EtiquetaSimulado, IonContent, IonIcon, IonSpinner, NgTemplateOutlet, UiBanner, UiBoton, UiSkeleton, UiVacio],
  styles: `
    h2, p { margin: 0; }
    .ui-pagina { gap: var(--espacio-6); }
    section { display: grid; grid-template-columns: minmax(0, 1fr); }
    h2 { display: flex; align-items: center; gap: var(--espacio-2); font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); }
    h2 ion-icon { flex: none; font-size: var(--icono); }
    .urge h2 { color: var(--peligro-texto); }
    .porque { margin-top: var(--espacio-1); }
    .enviar { margin-top: var(--espacio-4); }
    li.reporte { display: grid; gap: var(--espacio-1); padding: var(--espacio-4) 0 var(--espacio-2); border-bottom: 1px solid var(--borde); }
    .nombre { font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); color: var(--titulo); }
    .ui-pasos { margin: var(--espacio-2) 0 var(--espacio-1); }
    .devuelto .ui-pasos .actual { color: var(--peligro-texto); }
    .acciones { display: flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-2); }
    .acciones [variante=texto]:first-child { margin-inline-start: calc(-1 * var(--espacio-3)); }
    /* Menos visible que «Ver detalle»: antes de borrar, pregunta */
    .todos { justify-self: center; margin-top: var(--espacio-4); color: var(--suave); font-weight: var(--peso-texto); }
    .carga { display: grid; gap: var(--espacio-4); }
  `,
  template: `
    <!-- Sin conexión, el aviso de conexión ya lo dice: no se repite -->
    @if (error() && red.conectado()) { <app-aviso [texto]="error()" (cerrar)="error.set('')" /> }
    <ion-content>
      <header class="ui-cabecera"><h1>Mis reportes</h1></header>
      <div class="ui-pagina">
        @if (rechazados().length) {
          <section class="urge">
            <h2><ion-icon name="alert-circle-outline" aria-hidden="true" />Necesita tu atención</h2>
            <ul class="ui-filas">
              @for (p of rechazados(); track p.id) {
                <li class="reporte">
                  <ng-container [ngTemplateOutlet]="guardado" [ngTemplateOutletContext]="{ $implicit: p }" />
                  <p class="ui-texto">{{ enPalabras(p.motivo ?? 'No se aceptó.') }}</p>
                  <div class="acciones">
                    @if (!p.yaLlego) {
                      <button uiBoton variante="secundario" type="button" (click)="corregir(p)">Corregir</button>
                      <button uiBoton variante="texto" type="button" (click)="sincronizador.reintentar(p.id)">Reintentar</button>
                    }
                    <button uiBoton variante="texto" type="button" (click)="descartar(p)">Descartar</button>
                  </div>
                </li>
              }
            </ul>
          </section>
        }

        @if (enEspera().length) {
          <section>
            <h2>Por enviar</h2>
            <p class="ui-texto porque" role="status">{{ espera() }}</p>
            <button uiBoton principal class="enviar" type="button" [variante]="red.conectado() ? 'primario' : 'secundario'" (click)="sincronizador.sincronizar({ forzar: true })" [disabled]="sincronizador.enviando()">
              @if (sincronizador.enviando()) { <ion-spinner name="dots" aria-label="Enviando" /> } @else { {{ red.conectado() ? 'Enviar ahora' : 'Reintentar' }} }
            </button>
            <ul class="ui-filas">
              @for (p of enEspera(); track p.id) {
                <li class="reporte">
                  <ng-container [ngTemplateOutlet]="guardado" [ngTemplateOutletContext]="{ $implicit: p }" />
                  <div class="acciones">
                    <button uiBoton variante="secundario" type="button" (click)="editarSinEnviar(p)">Editar</button>
                    <button uiBoton variante="texto" type="button" (click)="descartar(p)">Descartar</button>
                  </div>
                </li>
              }
            </ul>
          </section>
        }

        @if (borrador(); as b) {
          <section>
            <h2>Borrador</h2>
            <ul class="ui-filas">
              <li class="reporte">
                <strong class="nombre">{{ b.nombre }}</strong>
                <p class="ui-texto ui-suave">Sin terminar, del {{ b.actualizado | date: 'dd/MM, HH:mm' }}</p>
                <div class="acciones">
                  <button uiBoton variante="secundario" type="button" (click)="continuar()">Continuar</button>
                  <button uiBoton variante="texto" type="button" (click)="descartarBorrador(b)">Descartar</button>
                </div>
              </li>
            </ul>
          </section>
        }

        @if (enviados().length) {
          <section>
            <h2>Enviados</h2>
            @if (haySimulados()) { <div class="porque"><app-etiqueta-simulado /></div> }
            <ul class="ui-filas">
              @for (r of enviados(); track r.id) {
                <li class="reporte" [class.devuelto]="r.estado === 'POR_CORREGIR'">
                  <strong class="nombre">{{ nombre(r) }}</strong>
                  <p class="ui-texto ui-suave">{{ r.creado_en | date: 'dd/MM, HH:mm' }}, {{ r.tiene_foto ? 'con foto' : 'sin foto' }}{{ r.ubicacion_aproximada ? ', ubicación aproximada' : '' }}</p>
                  <ol class="ui-pasos" [class.anulado]="r.estado === 'ANULADO'" [attr.aria-label]="'Estado del reporte: ' + textoEstado(r)">
                    @for (p of pasos(r.estado); track p.texto) {
                      <li [class.hecho]="p.hecho" [class.actual]="p.actual" [attr.aria-current]="p.actual ? 'step' : null">{{ p.texto }}</li>
                    }
                  </ol>
                  @if (motivo(r); as m) { <p class="ui-texto">{{ m }}</p> }
                  <div class="acciones">
                    @if (r.estado === 'POR_CORREGIR') {
                      <button uiBoton variante="secundario" type="button" (click)="corregirEnviado(r)">Corregir</button>
                    }
                    <button uiBoton variante="secundario" type="button" [attr.aria-label]="'Ver detalle del reporte de ' + nombre(r)" (click)="ver(r)">Ver detalle</button>
                  </div>
                </li>
              }
            </ul>
            <button uiBoton variante="texto" type="button" class="todos" (click)="borrarTodos()">Borrar todos mis reportes enviados</button>
          </section>
        } @else if (errorCarga()) {
          <section>
            <ui-banner [tono]="red.conectado() ? 'error' : 'sinred'" accion="Reintentar" (accionar)="cargar()">{{ red.conectado() ? errorCarga() : 'Sin conexión no se pueden ver los reportes enviados.' }}</ui-banner>
          </section>
        } @else if (!cargado()) {
          <div class="carga" role="status" aria-label="Cargando tus reportes"><ui-skeleton ancho="40%" /><ui-skeleton ancho="70%" /><ui-skeleton ancho="55%" /></div>
        }

        @if (vacio()) {
          <ui-vacio ilustracion="reportes" titulo="Aún no hay reportes" texto="Si ves agua acumulada en tu casa o en tu barrio, avísanos.">
            <button uiBoton principal (click)="continuar()">Hacer mi primer reporte</button>
          </ui-vacio>
        }
      </div>
    </ion-content>

    <ng-template #guardado let-p>
      <strong class="nombre">{{ p.nombre }}</strong>
      <p class="ui-texto ui-suave">{{ p.creado | date: 'dd/MM, HH:mm' }}{{ p.ubicacionAproximada ? ', ubicación aproximada' : '' }}</p>
    </ng-template>
  `,
})
export class MisReportesPage {
  protected readonly enPalabras = enPalabras;
  readonly sincronizador = inject(Sincronizador);
  protected readonly red = inject(Red);
  private readonly cola = inject(ColaInspecciones);
  private readonly api = inject(ApiReportes);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly alertas = inject(AlertController);

  readonly porEnviar = signal<Pendiente[]>([]);
  protected readonly rechazados = computed(() => this.porEnviar().filter((p) => p.estado === 'rechazada'));
  protected readonly enEspera = computed(() => this.porEnviar().filter((p) => p.estado !== 'rechazada'));
  protected readonly espera = motivoEspera(computed(() => this.enEspera().length > 0));
  readonly borrador = signal<BorradorGuardado | undefined>(undefined);
  readonly enviados = signal<Reporte[]>([]);
  protected readonly haySimulados = computed(() => this.enviados().some((r) => r.simulado));
  /** De una acción (borrar todos, corregir). Lo que no se pudo cargar se queda en su sitio de la pantalla. */
  readonly error = signal('');
  protected readonly errorCarga = signal('');
  protected readonly cargado = signal(false);
  readonly vacio = computed(
    () => this.cargado() && !this.errorCarga() && !this.porEnviar().length && !this.borrador() && !this.enviados().length,
  );

  constructor() {
    addIcons({ alertCircleOutline });
    // Cuando algo sale o se rechaza mientras se mira la lista
    effect(() => {
      this.sincronizador.pendientes();
      this.sincronizador.rechazadas();
      this.sincronizador.ultimoEnvio();
      untracked(() => void this.cargar());
    });
  }

  ionViewWillEnter(): Promise<void> {
    return this.cargar();
  }

  nombre(r: Reporte): string {
    return nombreTipo(r.tipo_criadero);
  }

  pasos = pasosDeEstado;

  textoEstado(r: Reporte): string {
    return TEXTO_ESTADO[r.estado ?? 'RECIBIDO'];
  }

  motivo(r: Reporte): string {
    return r.motivo ? (TEXTO_MOTIVO[r.motivo] ?? '') : '';
  }

  /** Corrige un reporte que supervisión devolvió: vuelve a «Recibido» y se revisa otra vez. */
  async corregirEnviado(r: Reporte): Promise<void> {
    const c = await pedirCorreccion(this.alertas, r);
    if (!c) return;
    this.error.set('');
    let fallo = '';
    try {
      const nueva = c.ubicar ? aproximar(await obtenerGps()) : undefined;
      await this.api.corregir(r.id, cuerpoCorreccion(r, c, nueva));
    } catch (e) {
      // 409: mientras tanto se cerró, o ya no estaba pendiente de corrección
      fallo = e instanceof HttpErrorResponse && e.status === 409 ? 'Este reporte ya cambió de estado y no se puede corregir.' : `No se pudo corregir. ${mensajeError(e)}`;
    }
    await this.cargar(); // con el estado de ahora, sea cual sea
    if (fallo) this.error.set(fallo);
  }

  continuar(): void {
    void this.router.navigateByUrl('/ciudadano/reportar');
  }

  ver(r: Reporte): void {
    void this.router.navigateByUrl(`/ciudadano/mis-reportes/${r.id}`);
  }

  editarSinEnviar(p: Pendiente): void {
    void this.router.navigateByUrl(`/ciudadano/mis-reportes/pendiente/${p.id}`);
  }

  async corregir(p: Pendiente): Promise<void> {
    // Solo cabe un borrador: antes de pisarlo, se pregunta
    if (this.borrador() && !(await this.confirmar('Se reemplazará el borrador que tienes.', 'Reemplazar'))) return;
    await this.sincronizador.corregir(p.id);
    this.continuar();
  }

  async descartar(p: Pendiente): Promise<void> {
    if (!(await this.confirmar(`El reporte de ${p.nombre} no se enviará.`, 'Descartar'))) return;
    await this.sincronizador.descartar(p.id);
    await this.cargar();
  }

  async descartarBorrador(b: BorradorGuardado): Promise<void> {
    if (!(await this.confirmar('Se borrará el borrador y su foto.', 'Descartar'))) return;
    await this.cola.quitarBorrador(b.usuario, OBJETO_REPORTE);
    await this.cargar();
  }

  async borrarTodos(): Promise<void> {
    const mensaje = 'Se borrarán del servidor todos tus reportes enviados y sus fotos, también los ya atendidos o anulados. No se puede deshacer.';
    if (!(await this.confirmar(mensaje, 'Borrar todos'))) return;
    this.error.set('');
    try {
      await this.api.borrarTodos();
      await this.cargar();
    } catch (e) {
      this.error.set(`No se pudo borrar. ${mensajeError(e)}`);
    }
  }

  protected async cargar(): Promise<void> {
    const usuario = this.sesion.usuario();
    if (!usuario) return;
    this.porEnviar.set(await this.sincronizador.propias());
    this.borrador.set(await this.cola.buscarBorrador(usuario.id, OBJETO_REPORTE));
    try {
      this.enviados.set(await this.api.mios());
      this.errorCarga.set('');
    } catch (e) {
      this.errorCarga.set(puntuar(`No se pueden cargar los enviados. ${mensajeError(e)}`));
    }
    this.cargado.set(true);
  }

  private async confirmar(mensaje: string, accion: string): Promise<boolean> {
    const alerta = await this.alertas.create({
      header: accion,
      message: mensaje,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: accion, role: 'destructive' }],
    });
    await alerta.present();
    return (await alerta.onDidDismiss()).role === 'destructive';
  }
}
