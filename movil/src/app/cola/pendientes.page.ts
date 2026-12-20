import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AlertController, IonButton, IonContent, IonHeader, IonIcon, IonSkeletonText, IonSpinner, IonTitle, IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircle, checkmarkCircle, checkmarkDoneCircleOutline, createOutline, timeOutline } from 'ionicons/icons';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { Demo } from '../core/demo/demo';
import { Sesion } from '../core/sesion';
import { BorradorGuardado, ColaInspecciones, esReporte, Enviada, Pendiente, fotosDe } from './cola';
import { Sincronizador } from './sincronizador';
import { Visitas } from '../core/visitas';

@Component({
  selector: 'app-pendientes',
  imports: [
    DatePipe, EtiquetaSimulado, RouterLink, IonButton, IonContent, IonHeader, IonIcon, IonSkeletonText, IonSpinner, IonTitle, IonToolbar,
  ],
  styles: `
    ul { display: grid; gap: var(--espacio-4); margin: var(--espacio-4) 0 0; padding: 0; list-style: none; }
    h2 { margin: 0; font-size: var(--letra-subtitulo); font-weight: 700; overflow-wrap: anywhere; }
    p { margin: var(--espacio-2) 0 0; font-size: var(--letra-texto); }
    .motivo { font-size: var(--letra-subtitulo); }
    .acciones { display: grid; grid-template-columns: 1fr 1fr; gap: var(--espacio-2); margin-top: var(--espacio-4); }
    .acciones ion-button { margin: 0; }
    .descartar { --color: var(--sev-critica-texto); }
    h3 { margin: var(--espacio-5) 0 0; font-size: var(--letra-subtitulo); font-weight: 700; }
    .vacio { padding: var(--espacio-5) var(--espacio-2); text-align: center; }
    .vacio ion-icon { font-size: var(--icono-l); color: var(--acento-texto); }
    ion-skeleton-text { height: 16px; border-radius: var(--radio-s); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-title>Enviar</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="vt-pagina">
        <ion-button expand="block" fill="outline" routerLink="/historial">Historial y mis números</ion-button>
        @if (!cargado()) {
          <div class="vt-tarjeta" aria-label="Cargando">
            <ion-skeleton-text [animated]="true" style="width: 40%" />
            <ion-skeleton-text [animated]="true" style="width: 70%" />
          </div>
        } @else {
          @if (lista().length) {
          <ion-button expand="block" (click)="sincronizar()" [disabled]="sincronizador.enviando()">
            @if (sincronizador.enviando()) { <ion-spinner name="dots" /> } @else { Sincronizar ahora }
          </ion-button>
          <ul>
            @for (p of lista(); track p.id) {
              <li class="vt-tarjeta">
                <h2>{{ p.nombre }}</h2>
                <p class="vt-suave">{{ p.creado | date: 'dd/MM HH:mm' }}, {{ cuantasFotos(p) }}</p>
                @if (p.estado === 'rechazada') {
                  <p>
                    <span class="vt-chip vt-chip--critico"><ion-icon name="alert-circle" aria-hidden="true" />Rechazada</span>
                  </p>
                  <p class="motivo">{{ p.motivo }}</p>
                  <div class="acciones">
                    <ion-button (click)="corregir(p)">Corregir</ion-button>
                    <ion-button fill="outline" (click)="reintentar(p)">Reintentar</ion-button>
                    <ion-button fill="outline" class="descartar" (click)="descartar(p)">Descartar</ion-button>
                  </div>
                } @else {
                  <p><span class="vt-chip vt-chip--medio"><ion-icon name="time-outline" aria-hidden="true" />Lista para enviar</span></p>
                }
              </li>
            }
          </ul>
          }

          @if (borradores().length) {
            <h3>Borradores</h3>
            <ul>
              @for (b of borradores(); track b.objetoId) {
                <li class="vt-tarjeta">
                  <h2>{{ b.nombre }}</h2>
                  <p class="vt-suave">Guardado el {{ b.actualizado | date: 'dd/MM HH:mm' }}</p>
                  <p><span class="vt-chip"><ion-icon name="create-outline" aria-hidden="true" />Borrador</span></p>
                  <div class="acciones">
                    <ion-button (click)="continuar(b)">Continuar</ion-button>
                    <ion-button fill="outline" class="descartar" (click)="descartarBorrador(b)">Descartar</ion-button>
                  </div>
                </li>
              }
            </ul>
          }

          @if (vacio()) {
            <div class="vacio">
              <ion-icon name="checkmark-done-circle-outline" aria-hidden="true" />
              <h2>Nada por enviar.</h2>
              <p class="vt-suave">Lo que empieces o no pueda salir se quedará aquí.</p>
            </div>
          }

          @if (enviadas().length) {
            <h3>Enviadas</h3>
            <ul>
              @for (e of enviadas(); track e.id) {
                <li class="vt-tarjeta">
                  <h2>{{ e.nombre }}</h2>
                  <p>
                    <span class="vt-chip vt-chip--bajo"><ion-icon name="checkmark-circle" aria-hidden="true" />Enviada</span>
                    @if (demo.datos()) { <app-etiqueta-simulado [icono]="false" /> }
                  </p>
                  <p class="vt-suave">{{ e.enviado | date: 'dd/MM HH:mm' }}</p>
                </li>
              }
            </ul>
          }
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
  readonly cargado = signal(false);

  constructor() {
    addIcons({ alertCircle, checkmarkCircle, checkmarkDoneCircleOutline, createOutline, timeOutline });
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

  private async cargar(): Promise<void> {
    this.lista.set(await this.sincronizador.propias());
    const usuario = this.sesion.usuario()?.id;
    this.borradores.set(usuario ? await this.cola.borradores(usuario) : []);
    this.enviadas.set(usuario ? (await this.cola.enviadas(usuario)).slice(0, 10) : []);
    this.cargado.set(true);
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
    if (esReporte(p.datos)) return; // los reportes ciudadanos tienen su propia pantalla
    const previo = await this.cola.buscarBorrador(p.usuario, p.datos.objeto_id);
    if (previo && !(await this.confirmarDescarte(`Hay un borrador de ${p.nombre} que se reemplazará por la rechazada.`))) return;
    await this.visitas.quitar(p.usuario, p.id);
    await this.sincronizador.corregir(p.id);
    const b = await this.cola.buscarBorrador(p.usuario, p.datos.objeto_id);
    if (b) await this.continuar(b);
  }

  async descartarBorrador(b: BorradorGuardado): Promise<void> {
    if (!(await this.confirmarDescarte(`Se borrará el borrador de ${b.nombre} y sus fotos.`))) return;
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
    if (!(await this.confirmarDescarte(`Se borrará la inspección de ${p.nombre} y sus fotos.`))) return;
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
