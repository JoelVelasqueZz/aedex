import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, IonButton, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircle, cameraOutline, checkmarkCircle, createOutline, timeOutline, trashOutline, warning } from 'ionicons/icons';
import { BorradorGuardado, ColaInspecciones, Pendiente } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Aviso } from '../componentes/aviso';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { ApiReportes } from './api-reportes';
import { OBJETO_REPORTE, Reporte, nombreTipo } from './reporte';

@Component({
  selector: 'app-mis-reportes',
  imports: [Aviso, DatePipe, EtiquetaSimulado, IonButton, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar],
  styles: `
    h2 { margin: var(--espacio-5) 0 var(--espacio-2); font-size: var(--letra-subtitulo); font-weight: 700; }
    .vt-tarjeta { margin-bottom: var(--espacio-2); }
    p { margin: 0 0 var(--espacio-2); line-height: 1.4; }
    .acciones { display: flex; gap: var(--espacio-2); margin-top: var(--espacio-4); }
    .acciones ion-button { flex: 1; }
    .marcas { display: flex; flex-wrap: wrap; gap: var(--espacio-2); }
    .vacio { padding: var(--espacio-7) var(--espacio-2); text-align: center; }
    .vacio > ion-icon { font-size: var(--icono-l); color: var(--acento-texto); }
    .vacio p { margin: var(--espacio-2) 0 var(--espacio-4); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra"><ion-title>Mis reportes</ion-title></ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="vt-pagina">
        @if (error()) { <app-aviso tipo="alerta" icono="warning" [texto]="error()" /> }

        @if (porEnviar().length) {
          <h2>Por enviar</h2>
          @for (p of porEnviar(); track p.id) {
            <section class="vt-tarjeta">
              <p><strong>{{ p.nombre }}</strong></p>
              <p class="vt-suave">{{ p.creado | date: 'dd/MM HH:mm' }}</p>
              @if (p.estado === 'rechazada') {
                <span class="vt-chip vt-chip--alto"><ion-icon name="alert-circle" aria-hidden="true" />Rechazado</span>
                <p>{{ p.motivo }}</p>
                <div class="acciones">
                  <ion-button (click)="corregir(p)">Corregir</ion-button>
                  <ion-button fill="outline" (click)="sincronizador.reintentar(p.id)">Reintentar</ion-button>
                </div>
              } @else {
                <span class="vt-chip"><ion-icon name="time-outline" aria-hidden="true" />Listo para enviar</span>
              }
              <div class="acciones">
                <ion-button fill="outline" (click)="descartar(p)">Descartar</ion-button>
              </div>
            </section>
          }
          <ion-button expand="block" (click)="sincronizador.sincronizar({ forzar: true })" [disabled]="sincronizador.enviando()">
            Sincronizar ahora
          </ion-button>
        }

        @if (borrador(); as b) {
          <h2>Borrador</h2>
          <section class="vt-tarjeta">
            <p><strong>{{ b.nombre }}</strong></p>
            <p class="vt-suave">Guardado el {{ b.actualizado | date: 'dd/MM HH:mm' }}</p>
            <span class="vt-chip"><ion-icon name="create-outline" aria-hidden="true" />Borrador</span>
            <div class="acciones">
              <ion-button (click)="continuar()">Continuar</ion-button>
              <ion-button fill="outline" (click)="descartarBorrador(b)">Descartar</ion-button>
            </div>
          </section>
        }

        @if (enviados().length) {
          <h2>Enviados</h2>
          @for (r of enviados(); track r.id) {
            <section class="vt-tarjeta">
              <p><strong>{{ nombre(r) }}</strong></p>
              <p class="vt-suave">{{ r.creado_en | date: 'dd/MM HH:mm' }}, {{ r.tiene_foto ? 'con foto' : 'sin foto' }}</p>
              <div class="marcas">
                <span class="vt-chip vt-chip--bajo"><ion-icon name="checkmark-circle" aria-hidden="true" />Enviado</span>
                @if (r.simulado) {
                  <app-etiqueta-simulado />
                }
              </div>
              <div class="acciones">
                <ion-button fill="outline" (click)="borrar(r)">
                  <ion-icon slot="start" name="trash-outline" aria-hidden="true" />Borrar
                </ion-button>
              </div>
            </section>
          }
          <ion-button expand="block" fill="clear" color="danger" (click)="borrarTodos()">Borrar todos mis reportes</ion-button>
        }

        @if (vacio()) {
          <div class="vacio">
            <ion-icon name="camera-outline" aria-hidden="true" />
            <p class="vt-suave">Todavía no has hecho ningún reporte.</p>
            <ion-button expand="block" (click)="continuar()">Hacer mi primer reporte</ion-button>
          </div>
        }
      </div>
    </ion-content>
  `,
})
export class MisReportesPage {
  readonly sincronizador = inject(Sincronizador);
  private readonly cola = inject(ColaInspecciones);
  private readonly api = inject(ApiReportes);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly alertas = inject(AlertController);

  readonly porEnviar = signal<Pendiente[]>([]);
  readonly borrador = signal<BorradorGuardado | undefined>(undefined);
  readonly enviados = signal<Reporte[]>([]);
  readonly error = signal('');
  private readonly cargado = signal(false);
  readonly vacio = computed(
    () => this.cargado() && !this.error() && !this.porEnviar().length && !this.borrador() && !this.enviados().length,
  );

  constructor() {
    addIcons({ alertCircle, cameraOutline, checkmarkCircle, createOutline, timeOutline, trashOutline, warning });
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

  continuar(): void {
    void this.router.navigateByUrl('/ciudadano/reportar');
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

  async borrar(r: Reporte): Promise<void> {
    const mensaje = `Se borrará del servidor el reporte de ${this.nombre(r)} y su foto. No se puede deshacer.`;
    if (!(await this.confirmar(mensaje, 'Borrar'))) return;
    await this.quitarDelServidor(() => this.api.borrar(r.id));
  }

  async borrarTodos(): Promise<void> {
    const mensaje = 'Se borrarán del servidor todos tus reportes enviados y sus fotos. No se puede deshacer.';
    if (!(await this.confirmar(mensaje, 'Borrar todos'))) return;
    await this.quitarDelServidor(() => this.api.borrarTodos());
  }

  private async quitarDelServidor(borrar: () => Promise<void>): Promise<void> {
    try {
      await borrar();
      await this.cargar();
    } catch (e) {
      this.error.set(`No se pudo borrar. ${mensajeError(e)}`);
    }
  }

  private async cargar(): Promise<void> {
    const usuario = this.sesion.usuario();
    if (!usuario) return;
    this.porEnviar.set(await this.sincronizador.propias());
    this.borrador.set(await this.cola.buscarBorrador(usuario.id, OBJETO_REPORTE));
    try {
      this.enviados.set(await this.api.mios());
      this.error.set('');
    } catch (e) {
      this.error.set(`No se pueden cargar los enviados. ${mensajeError(e)}`);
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
