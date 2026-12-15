import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonBackButton, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonSpinner, IonTextarea, IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add, alertCircle, cameraOutline, checkmarkCircle, ellipseOutline, locateOutline, refresh, remove, sunny, warning, water,
} from 'ionicons/icons';
import { Aviso } from '../componentes/aviso';
import { Exito } from '../componentes/exito';
import { FranjaSync } from '../componentes/franja-sync';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { ColaInspecciones, DatosInspeccion } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Demo } from '../core/demo';
import { esDemo } from '../core/demo-datos';
import { distanciaMetros } from '../core/geo';
import { mensajeError } from '../core/mensajes';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { Visitas } from '../core/visitas';
import { obtenerGps, tomarFoto } from '../inspeccion/dispositivo';
import { vibrarExito } from '../inspeccion/tacto';
import { Borrador, Gps, ajustarHuevos, chipUbicacion, validarBorrador } from '../inspeccion/formulario';

/** Cuánto se espera al envío antes de dejarlo en segundo plano. */
const ESPERA_ENVIO_MS = 10_000;
const DURACION_EXITO_MS = 1_800;

@Component({
  selector: 'app-inspeccion',
  imports: [
    Aviso, Exito, FranjaSync, RotuloDemo, FormsModule, IonBackButton, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonSpinner,
    IonTextarea, IonTitle, IonToolbar,
  ],
  templateUrl: 'inspeccion.page.html',
  styleUrl: 'inspeccion.page.scss',
})
export class InspeccionPage {
  private readonly trampas = inject(Trampas);
  private readonly cola = inject(ColaInspecciones);
  private readonly sincronizador = inject(Sincronizador);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly red = inject(Red);
  private readonly demo = inject(Demo);
  private readonly visitas = inject(Visitas);

  // Del enlace: /inspeccion/:objetoId?canal=&firma=
  readonly objetoId = input.required<string>();
  readonly canal = input<DatosInspeccion['canal']>('MANUAL');
  readonly firma = input<string>();

  private readonly trampa = signal<Trampa | undefined>(undefined);
  readonly titulo = computed(() => nombreTrampa(this.trampa() ?? { objeto_id: this.objetoId() }));
  readonly gps = signal<Gps | undefined>(undefined);
  readonly buscandoGps = signal(false);
  readonly errorGps = signal('');
  readonly distancia = computed(() => {
    const g = this.gps();
    const t = this.trampa();
    if (!g || !t) return null;
    const [lng, lat] = t.ubicacion.coordinates;
    return Math.round(distanciaMetros(g, { lat, lng }));
  });
  readonly estado = signal<Borrador['estado']>(undefined);
  readonly vistaFoto = signal('');
  /** Tras el primer «Guardar» los errores de los campos se recalculan al corregirlos. */
  readonly intentado = signal(false);
  /** Errores que no son de un campo: la foto o el servidor. */
  readonly errorGuardado = signal('');
  readonly guardando = signal(false);
  /** Mensaje de la confirmación; vacío mientras no se haya guardado. */
  readonly exito = signal('');
  private salida?: ReturnType<typeof setTimeout>;
  readonly chip = computed(() => chipUbicacion(this.buscandoGps(), this.gps(), this.distancia()));
  readonly opciones = [
    { valor: 'CON_AGUA', texto: 'Con agua', icono: 'water' },
    { valor: 'SECA', texto: 'Seca', icono: 'sunny' },
  ] as const;
  readonly huevos = signal<number | string | null>(null);
  readonly observaciones = signal('');
  private readonly borrador = computed<Borrador>(() => {
    const h = this.huevos();
    return {
      estado: this.estado(),
      huevos: h === null || h === '' ? null : Number(h),
      observaciones: (this.observaciones() ?? '').trim(),
      gps: this.gps(),
    };
  });
  readonly errores = computed(() => (this.intentado() ? validarBorrador(this.borrador()) : []));
  private foto?: Blob;
  private id = crypto.randomUUID();

  constructor() {
    addIcons({ add, alertCircle, cameraOutline, checkmarkCircle, ellipseOutline, locateOutline, refresh, remove, sunny, warning, water });
  }

  ajustar(paso: number): void {
    this.huevos.set(ajustarHuevos(this.huevos(), paso));
  }

  async ionViewWillEnter(): Promise<void> {
    this.limpiar();
    this.trampa.set(await this.trampas.buscar(this.objetoId()));
    await this.ubicar();
  }

  ionViewWillLeave(): void {
    clearTimeout(this.salida);
  }

  elegirEstado(valor: Borrador['estado']): void {
    this.estado.set(valor);
  }

  async ubicar(): Promise<void> {
    this.buscandoGps.set(true);
    this.errorGps.set('');
    try {
      // En la demostración el teléfono «está» a unos metros de la trampa simulada
      const simulada = this.demo.datos() && esDemo(this.objetoId()) ? this.trampa()?.ubicacion.coordinates : undefined;
      this.gps.set(simulada ? { lat: simulada[1] + 0.00005, lng: simulada[0], precision: 5 } : await obtenerGps());
    } catch (e) {
      this.gps.set(undefined);
      this.errorGps.set(`No se pudo obtener la ubicación: ${mensajeError(e)}.`);
    } finally {
      this.buscandoGps.set(false);
    }
  }

  async fotografiar(): Promise<void> {
    try {
      this.ponerFoto(await tomarFoto());
    } catch (e) {
      const mensaje = mensajeError(e);
      if (!/cancel/i.test(mensaje)) this.errorGuardado.set(`No se pudo usar la foto. ${mensaje}`);
    }
  }

  async guardar(): Promise<void> {
    this.intentado.set(true);
    this.errorGuardado.set('');
    const borrador = this.borrador();
    const usuario = this.sesion.usuario();
    if (this.errores().length || !usuario) return;

    this.guardando.set(true);
    try {
      await this.encolar(borrador, usuario.id);
      await Promise.race([this.sincronizador.sincronizar(), new Promise((r) => setTimeout(r, ESPERA_ENVIO_MS))]);
      await this.informar(usuario.id);
    } catch (e) {
      this.errorGuardado.set(`No se pudo guardar. ${mensajeError(e)}`);
    } finally {
      // Con la confirmación en pantalla el botón sigue bloqueado
      if (!this.exito()) this.guardando.set(false);
    }
  }

  /** Todo pasa por la cola: con o sin señal, primero queda en el teléfono. */
  private async encolar(b: Borrador, usuario: string): Promise<void> {
    const connected = await this.red.comprobar();
    await this.cola.agregar({
      id: this.id,
      usuario,
      nombre: this.titulo(),
      creado: Date.now(),
      datos: {
        id: this.id,
        objeto_id: this.objetoId(),
        ...(this.canal() !== 'MANUAL' && { firma: this.firma() }),
        canal: this.canal(),
        timestamp: new Date().toISOString(),
        gps: b.gps!,
        formulario: { estado: b.estado!, huevos: b.huevos!, ...(b.observaciones && { observaciones: b.observaciones }) },
        capturada_offline: !connected,
      },
      ...(this.foto && { foto: { bytes: await this.foto.arrayBuffer(), tipo: this.foto.type } }),
    });
  }

  private async informar(usuario: string): Promise<void> {
    const enCola = await this.cola.buscar(this.id);
    if (enCola?.estado === 'rechazada') {
      // Rechazo inmediato: se corrige aquí mismo, sin dejarla en la cola
      await this.sincronizador.descartar(this.id);
      this.errorGuardado.set(enCola.motivo ?? 'El servidor rechazó la inspección');
      return;
    }
    await this.visitas.registrar(usuario, this.id, this.objetoId());
    const espera = this.red.enEsperaDeWifi() ? 'al conectarte a una Wi-Fi' : 'cuando haya señal';
    this.exito.set(enCola ? `Guardada. Se enviará ${espera}` : 'Inspección enviada');
    void vibrarExito();
    this.salida = setTimeout(() => void this.router.navigateByUrl('/ruta', { replaceUrl: true }), DURACION_EXITO_MS);
  }

  private ponerFoto(foto?: Blob): void {
    if (this.vistaFoto()) URL.revokeObjectURL(this.vistaFoto());
    this.foto = foto;
    this.vistaFoto.set(foto ? URL.createObjectURL(foto) : '');
  }

  private limpiar(): void {
    this.id = crypto.randomUUID();
    this.huevos.set(null);
    this.observaciones.set('');
    this.estado.set(undefined);
    this.gps.set(undefined);
    this.intentado.set(false);
    this.errorGuardado.set('');
    this.exito.set('');
    this.guardando.set(false);
    this.ponerFoto(undefined);
  }
}
