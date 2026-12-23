import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, IonContent, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, checkmarkCircleOutline, checkmarkDoneCircleOutline, createOutline, statsChartOutline, timeOutline } from 'ionicons/icons';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { Simulado } from '../core/simulado';
import { Demo } from '../core/demo/demo';
import { Sesion } from '../core/sesion';
import { BorradorGuardado, ColaInspecciones, esInspeccion, esInstalacion, Enviada, Pendiente, fotosDe } from './cola';
import { Sincronizador } from './sincronizador';
import { UiBoton, UiChip, UiFila, UiSkeleton, UiTarjeta, UiVacio } from '../ui';
import { Trampas, nombreGuardado, sinCodigo } from '../core/trampas';
import { Visitas } from '../core/visitas';

@Component({
  selector: 'app-pendientes',
  imports: [DatePipe, EtiquetaSimulado, IonContent, IonSpinner, UiBoton, UiChip, UiFila, UiSkeleton, UiTarjeta, UiVacio],
  styles: `
    .lista { display: grid; gap: var(--espacio-3); margin: 0; padding: 0; list-style: none; }
    .acciones { display: grid; grid-template-columns: 1fr 1fr; gap: var(--espacio-2); }
    .motivo { margin: 0; }
    .nombre { margin: 0; font-size: var(--letra-subtitulo); font-weight: var(--peso-etiqueta); color: var(--titulo); overflow-wrap: anywhere; }
    .marcas { display: flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-2); }
  `,
  template: `
    <ion-content>
      <header class="ui-cabecera">
        <div>
          <h1>Cola</h1>
          <p>Lo que falta enviar y lo que ya salió</p>
        </div>
      </header>
      <div class="ui-pagina">
        @if (!cargado()) {
          <ui-tarjeta role="status" aria-label="Cargando">
            <ui-skeleton ancho="40%" />
            <ui-skeleton ancho="70%" />
          </ui-tarjeta>
        } @else {
          @if (lista().length) {
            <button uiBoton principal type="button" (click)="sincronizar()" [disabled]="sincronizador.enviando()">
              @if (sincronizador.enviando()) { <ion-spinner name="dots" /> } @else { Sincronizar ahora }
            </button>
            <ul class="lista">
              @for (p of lista(); track p.id) {
                <li>
                  <ui-tarjeta>
                    <p class="nombre">{{ titulo(p) }}</p>
                    @if (sinCodigo(titulo(p))) {
                      <p class="ui-texto ui-suave">Recibirá su código al enviarla.</p>
                    }
                    <p class="ui-texto ui-suave">{{ p.creado | date: 'dd/MM HH:mm' }}{{ detalle(p) }}</p>
                    @if (p.estado === 'rechazada') {
                      <div class="marcas"><ui-chip tono="peligro" icono="alert-circle-outline">Rechazada</ui-chip></div>
                      <p class="ui-texto motivo">{{ p.motivo }}</p>
                      <div class="acciones">
                        @if (instalacion(p)) {
                          <button uiBoton type="button" (click)="volverAMedir(p)">Volver a medir</button>
                        } @else {
                          <button uiBoton type="button" (click)="corregir(p)">Corregir</button>
                        }
                        <button uiBoton variante="secundario" type="button" (click)="reintentar(p)">Reintentar</button>
                      </div>
                      <button uiBoton variante="peligro" type="button" (click)="descartar(p)">Descartar</button>
                    } @else if (sincronizador.esperaRol(p)) {
                      <div class="marcas"><ui-chip icono="time-outline">En espera</ui-chip></div>
                      <p class="ui-texto motivo">Solo la envía un técnico. Se enviará sola si vuelves a tener ese rol.</p>
                    } @else {
                      <div class="marcas"><ui-chip tono="aviso" icono="time-outline">Lista para enviar</ui-chip></div>
                    }
                  </ui-tarjeta>
                </li>
              }
            </ul>
          }

          @if (borradores().length) {
            <h2 class="ui-titulo-seccion">Borradores</h2>
            <ul class="lista">
              @for (b of borradores(); track b.objetoId) {
                <li>
                  <ui-tarjeta>
                    <p class="nombre">{{ legible(b.nombre, b.objetoId) }}</p>
                    <p class="ui-texto ui-suave">Guardado el {{ b.actualizado | date: 'dd/MM HH:mm' }}</p>
                    <div class="marcas"><ui-chip icono="create-outline">Borrador</ui-chip></div>
                    <div class="acciones">
                      <button uiBoton type="button" (click)="continuar(b)">Continuar</button>
                      <button uiBoton variante="peligro" type="button" (click)="descartarBorrador(b)">Descartar</button>
                    </div>
                  </ui-tarjeta>
                </li>
              }
            </ul>
          }

          @if (vacio()) {
            <ui-vacio ilustracion="cola" titulo="Nada por enviar" texto="Lo que empieces o no pueda salir se quedará aquí." />
          }

          @if (enviadas().length) {
            <h2 class="ui-titulo-seccion">Enviadas</h2>
            <ul class="lista">
              @for (e of enviadas(); track e.id) {
                <li>
                  <ui-tarjeta>
                    <p class="nombre">{{ legible(e.nombre) }}</p>
                    <div class="marcas">
                      <ui-chip tono="ok" icono="checkmark-circle-outline">Enviada</ui-chip>
                      @if (demo.datos()) { <app-etiqueta-simulado /> }
                    </div>
                    <p class="ui-texto ui-suave">{{ e.enviado | date: 'dd/MM HH:mm' }}</p>
                  </ui-tarjeta>
                </li>
              }
            </ul>
          }

          <ui-tarjeta lista>
            <ui-fila icono="stats-chart-outline" titulo="Historial y mis números" detalle="Lo que has inspeccionado" enlace (click)="irHistorial()" />
          </ui-tarjeta>
        }
      </div>
    </ion-content>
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
  private readonly cola = inject(ColaInspecciones);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly trampas = inject(Trampas);
  readonly cargado = signal(false);
  protected readonly sinCodigo = sinCodigo;
  /** Código de cada ovitrampa que el teléfono ya conoce. */
  private readonly codigos = signal<ReadonlyMap<string, string>>(new Map());

  constructor() {
    addIcons({ alertCircleOutline, checkmarkCircleOutline, checkmarkDoneCircleOutline, createOutline, statsChartOutline, timeOutline });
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

  titulo(p: Pendiente): string {
    return this.legible(p.nombre, 'objeto_id' in p.datos ? p.datos.objeto_id : undefined);
  }

  instalacion(p: Pendiente): boolean {
    return esInstalacion(p.datos);
  }

  /** Una instalación no lleva fotos: no se cuentan. */
  detalle(p: Pendiente): string {
    return esInstalacion(p.datos) ? '' : `, ${this.cuantasFotos(p)}`;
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
    return n === 0 ? 'sin fotos' : n === 1 ? '1 foto' : `${n} fotos`;
  }

  async continuar(b: BorradorGuardado): Promise<void> {
    await this.router.navigate(['/inspeccion', b.objetoId], { queryParams: { canal: b.canal, firma: b.firma } });
  }

  async corregir(p: Pendiente): Promise<void> {
    // Solo cabe un borrador por trampa: antes de pisar uno, se pregunta
    if (!esInspeccion(p.datos)) return; // reportes e instalaciones tienen su propia pantalla
    const previo = await this.cola.buscarBorrador(p.usuario, p.datos.objeto_id);
    if (previo && !(await this.confirmarDescarte(`Hay un borrador de ${this.titulo(p)} que se reemplazará por la rechazada.`))) return;
    await this.visitas.quitar(p.usuario, p.id);
    await this.sincronizador.corregir(p.id);
    const b = await this.cola.buscarBorrador(p.usuario, p.datos.objeto_id);
    if (b) await this.continuar(b);
  }

  async descartarBorrador(b: BorradorGuardado): Promise<void> {
    if (!(await this.confirmarDescarte(`Se borrará el borrador de ${this.legible(b.nombre, b.objetoId)} y sus fotos.`))) return;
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
      ? `Se borrará del teléfono: ${this.titulo(p)}. La ovitrampa seguirá sin instalar.`
      : `Se borrará la inspección de ${this.titulo(p)} y sus fotos.`;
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
