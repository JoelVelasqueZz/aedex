import { Component, ElementRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  AlertController, IonBackButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonSpinner, IonTextarea, IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, cameraOutline, checkmarkCircleOutline, checkmarkOutline, locateOutline, sunnyOutline, warningOutline, waterOutline } from 'ionicons/icons';
import { Aviso } from '../componentes/aviso';
import { ComoLlegarBloque } from '../componentes/como-llegar';
import { Foto, Fotos } from '../componentes/fotos';
import { PermisoDenegado } from '../componentes/permiso-denegado';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { BorradorGuardado, ColaInspecciones, DatosInspeccion, FotoGuardada } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Ajustes } from '../core/ajustes';
import { Demo } from '../core/demo/demo';
import { esDemo } from '../core/demo/demo-datos';
import { Posicion, distanciaMetros } from '../core/geo';
import { ROLES_SUPERVISION } from '../core/guards';
import { mensajeError } from '../core/mensajes';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { Nombres, Rotulo } from '../core/nombres';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { Visitas } from '../core/visitas';
import { MAXIMO_FOTOS, obtenerGps, tomarFoto } from './dispositivo';
import { motivoGps, ubicacionNegada } from '../instalacion/medidor';
import { distanciaLegible } from '../ruta/progreso';
import { vibrarExito } from './tacto';
import { Borrador, GEOCERCA_M, Gps, chipUbicacion, erroresPorCampo } from './formulario';
import { UiBoton } from '../ui';
import { Tecla, UiTeclado, teclear } from './teclado';
import { Lecturas, diasDesde, textoUltima } from '../core/lecturas';
import { ApiHistorial } from '../historial/api-historial';
import { fotosDeVisita } from '../historial/fotos-visita';

interface FotoVista extends FotoGuardada {
  url: string;
}

/** Las demás están en Historial. */
const FOTOS_ANTERIORES = 6;

/** En el orden en que se ven. */
const CAMPOS = ['gps', 'estado', 'huevos', 'observaciones'] as const;

@Component({
  selector: 'app-inspeccion',
  imports: [
    Aviso, ComoLlegarBloque, Fotos, PermisoDenegado, RotuloDemo, FormsModule, IonBackButton, IonButtons, IonContent, IonFooter, IonHeader,
    IonIcon, IonSpinner, IonTextarea, IonTitle, IonToolbar, UiBoton, UiTeclado,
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
  private readonly ajustes = inject(Ajustes);
  private readonly lecturas = inject(Lecturas);
  private readonly historial = inject(ApiHistorial);
  private readonly alertas = inject(AlertController);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  // Del enlace: /inspeccion/:objetoId?canal=&firma=
  readonly objetoId = input.required<string>();
  readonly canal = input<DatosInspeccion['canal']>('MANUAL');
  readonly firma = input<string>();

  private readonly trampa = signal<Trampa | undefined>(undefined);
  readonly titulo = computed(() => nombreTrampa(this.trampa() ?? { objeto_id: this.objetoId() }));
  private readonly nombres = inject(Nombres);
  /** Lo que se lee arriba: el lugar y el código. Lo que se guarda y se envía sigue siendo `titulo`. */
  readonly rotulo = signal<Rotulo | null>(null);
  readonly gps = signal<Gps | undefined>(undefined);
  readonly buscandoGps = signal(false);
  readonly errorGps = signal('');
  readonly gpsNegado = signal(false);
  readonly distancia = computed(() => {
    const g = this.gps();
    const t = this.trampa();
    if (!g || !t) return null;
    const [lng, lat] = t.ubicacion.coordinates;
    return Math.round(distanciaMetros(g, { lat, lng }));
  });
  /** Dónde está la ovitrampa, para «Cómo llegar». Sin la trampa en la ruta guardada, no hay destino. */
  readonly destino = computed<Posicion | null>(() => {
    const t = this.trampa();
    if (!t) return null;
    const [lng, lat] = t.ubicacion.coordinates;
    return { lat, lng };
  });
  /** «Hace 9 días»: solo si la lista de lecturas ya se bajó en Hoy y esta trampa está en ella. */
  readonly ultimaLectura = computed(() => {
    const l = this.lecturas.lista().find((x) => x.objeto_id.toLowerCase() === this.objetoId().toLowerCase());
    return l ? textoUltima(diasDesde(l.ultima_lectura, new Date())) : '';
  });
  /** Las que esta persona tomó aquí en otras visitas; sin señal o sin ninguna, no sale nada. */
  readonly anteriores = signal<Foto[]>([]);
  readonly estado = signal<Borrador['estado']>(undefined);
  readonly fotos = signal<FotoVista[]>([]);
  readonly maximoFotos = MAXIMO_FOTOS;
  readonly envioAutomatico = inject(Ajustes).envioAutomatico;
  /** Cómo se llegó a la trampa: el enlace o, si se retoma un borrador, lo que se leyó entonces. */
  readonly origen = signal<{ canal: DatosInspeccion['canal']; firma?: string }>({ canal: 'MANUAL' });
  /** Solo supervisión, con el QR delante: la firma demuestra que está junto a la trampa. */
  readonly puedeReubicar = computed(
    () =>
      ROLES_SUPERVISION.includes(this.sesion.usuario()?.rol ?? '') &&
      this.origen().canal !== 'MANUAL' &&
      !!this.origen().firma &&
      this.trampa()?.tipo === 'OVITRAMPA',
  );
  /** Solo entonces se autoguarda: antes, el formulario vacío pisaría el borrador. */
  private readonly listo = signal(false);
  /** Tras el primer «Guardar» los errores de los campos se recalculan al corregirlos. */
  readonly intentado = signal(false);
  /** Errores que no son de un campo: la foto o el servidor. */
  readonly errorGuardado = signal('');
  readonly guardando = signal(false);
  readonly chip = computed(() => chipUbicacion(this.buscandoGps(), this.gps(), this.distancia()));
  /** Con espacio duro: «±6 m» no se parte en dos líneas. */
  readonly gpsTexto = computed(() =>
    (this.lejos() ? `Estás a ${distanciaLegible(this.distancia())} de la ovitrampa` : this.chip().texto).replace(/(\d) (k?m)\b/g, '$1\u00a0$2'),
  );
  private readonly lejos = computed(() => !this.buscandoGps() && (this.distancia() ?? 0) > GEOCERCA_M);
  /** Rojo solo si hay que acercarse; sin ubicación también, pero cuando ya se intentó guardar. */
  readonly gpsTono = computed(() => (this.lejos() || this.porCampo().gps ? 'mal' : this.chip().clase === 'vt-chip--bajo' ? 'bien' : ''));
  /** Qué hacer con lo que dice el GPS, junto a él. */
  readonly ayudaGps = computed(() => {
    if (this.buscandoGps()) return '';
    if (!this.gps()) return this.errorGps() || this.porCampo().gps || '';
    const impreciso = (this.gps()?.precision ?? 0) > GEOCERCA_M;
    if (this.lejos()) return `Acércate a ${GEOCERCA_M} m o menos${impreciso ? ', a cielo abierto,' : ''} y toca «Actualizar».`;
    return impreciso ? 'Sal a cielo abierto y toca «Actualizar».' : '';
  });
  readonly opciones = [
    { valor: 'CON_AGUA', texto: 'Con agua', icono: 'water-outline' },
    { valor: 'SECA', texto: 'Seca', icono: 'sunny-outline' },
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
  /** Se recalculan con cada cambio: desaparecen en cuanto el campo está bien. */
  readonly porCampo = computed(() => (this.intentado() ? erroresPorCampo(this.borrador()) : {}));
  /** Lo que se guarda solo mientras se escribe. La ubicación no: se vuelve a medir. */
  private readonly contenido = computed(() => {
    const { estado, huevos, observaciones } = this.borrador();
    return { estado, huevos, observaciones, fotos: this.fotos().map(({ bytes, tipo }) => ({ bytes, tipo })) };
  });
  readonly conContenido = computed(() => {
    const c = this.contenido();
    return !!c.estado || c.huevos !== null || !!c.observaciones || c.fotos.length > 0;
  });
  private id = crypto.randomUUID();

  constructor() {
    addIcons({ alertCircleOutline, cameraOutline, checkmarkCircleOutline, checkmarkOutline, locateOutline, sunnyOutline, warningOutline, waterOutline });
    effect(() => {
      const contenido = this.contenido();
      if (this.listo()) untracked(() => void this.autoguardar(contenido));
    });
  }

  /** Una tecla del teclado grande: el conteo siempre es un entero de 0 a 100 000. */
  teclear(tecla: Tecla): void {
    const h = this.huevos();
    this.huevos.set(teclear(h === null || h === '' ? null : Number(h), tecla));
  }

  async ionViewWillEnter(): Promise<void> {
    this.limpiar();
    // La fecha de la última lectura es un dato extra: si no llega, la ficha se ve igual
    if (!this.lecturas.lista().length) void this.lecturas.cargar();
    void this.traerAnteriores();
    this.trampa.set(await this.trampas.buscar(this.objetoId()));
    this.rotulo.set(await this.nombres.de(this.titulo(), this.trampa()?.zona_id));
    await this.recuperar();
    this.listo.set(true);
    await this.ubicar();
  }

  private async traerAnteriores(): Promise<void> {
    const id = this.objetoId();
    if (esDemo(id)) return;
    try {
      const visitas = await this.historial.conFoto(id, FOTOS_ANTERIORES);
      if (id === this.objetoId()) this.anteriores.set(visitas.flatMap((v) => fotosDeVisita(this.historial, v, true)).slice(0, FOTOS_ANTERIORES));
    } catch {
      this.anteriores.set([]);
    }
  }

  ionViewWillLeave(): void {
    // Lo último que se tocó quizá no llegó a autoguardarse
    if (this.listo()) void this.autoguardar(this.contenido());
    this.listo.set(false);
  }

  async reubicar(): Promise<void> {
    await this.router.navigate(['/instalacion', this.objetoId()], { queryParams: { firma: this.origen().firma, nombre: this.titulo() } });
  }

  elegirEstado(valor: Borrador['estado']): void {
    this.estado.set(valor);
  }

  async ubicar(): Promise<void> {
    this.buscandoGps.set(true);
    this.gpsNegado.set(false);
    this.errorGps.set('');
    try {
      // En la demostración el teléfono «está» a unos metros de la trampa simulada
      const simulada = this.demo.datos() && esDemo(this.objetoId()) ? this.trampa()?.ubicacion.coordinates : undefined;
      this.gps.set(simulada ? { lat: simulada[1] + 0.00005, lng: simulada[0], precision: 5 } : await obtenerGps());
    } catch (e) {
      this.gps.set(undefined);
      this.gpsNegado.set(ubicacionNegada(e));
      this.errorGps.set(`No se pudo obtener la ubicación: ${motivoGps(e)}.`);
    } finally {
      this.buscandoGps.set(false);
    }
  }

  async fotografiar(): Promise<void> {
    if (this.fotos().length >= MAXIMO_FOTOS) return;
    try {
      const foto = await tomarFoto();
      const nueva = { bytes: await foto.arrayBuffer(), tipo: foto.type, url: URL.createObjectURL(foto) };
      this.fotos.update((f) => [...f, nueva]);
    } catch (e) {
      const mensaje = mensajeError(e);
      if (!/cancel/i.test(mensaje)) this.errorGuardado.set(`No se pudo usar la foto. ${mensaje}`);
    }
  }

  quitarFoto(foto: FotoVista): void {
    URL.revokeObjectURL(foto.url);
    this.fotos.update((f) => f.filter((otra) => otra !== foto));
  }

  /** Una sola confirmación; después se sale sin esperar al envío. */
  async guardar(): Promise<void> {
    this.intentado.set(true);
    this.errorGuardado.set('');
    const borrador = this.borrador();
    const usuario = this.sesion.usuario();
    const [falta] = CAMPOS.filter((c) => this.porCampo()[c]);
    if (falta) return this.mostrar(falta);
    if (!usuario || this.guardando()) return;

    this.guardando.set(true);
    try {
      if (!(await this.confirmar(borrador))) return;
      this.listo.set(false); // que un autoguardado tardío no resucite el borrador
      await this.encolar(borrador, usuario.id);
      await this.cola.quitarBorrador(usuario.id, this.objetoId());
      await this.visitas.registrar(usuario.id, this.id, this.objetoId());
      // Sin esperar: la franja de estado cuenta cómo va
      void this.sincronizador.sincronizar();
      void vibrarExito();
      await this.router.navigateByUrl('/ruta', { replaceUrl: true });
    } catch (e) {
      this.listo.set(true);
      this.errorGuardado.set(`No se pudo guardar. ${mensajeError(e)}`);
    } finally {
      this.guardando.set(false);
    }
  }

  /** Lleva a la vista el primer campo que falta: el botón está siempre abajo y el campo puede no verse. */
  private mostrar(campo: (typeof CAMPOS)[number]): void {
    this.raiz.querySelector(`[data-campo=${campo}]`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }

  private async confirmar(b: Borrador): Promise<boolean> {
    const enviar = this.ajustes.envioAutomatico();
    const fotos = this.fotos().length;
    const alerta = await this.alertas.create({
      header: enviar ? 'Enviar inspección' : 'Guardar para enviar',
      message: `${this.titulo()}: ${b.estado === 'SECA' ? 'seca' : 'con agua'}, ${b.huevos} ${b.huevos === 1 ? 'huevo' : 'huevos'}, ${fotos} ${fotos === 1 ? 'foto' : 'fotos'}.`,
      buttons: [{ text: 'Seguir editando', role: 'cancel' }, { text: enviar ? 'Enviar' : 'Guardar', role: 'confirm' }],
    });
    await alerta.present();
    return (await alerta.onDidDismiss()).role === 'confirm';
  }

  private async recuperar(): Promise<void> {
    const usuario = this.sesion.usuario();
    const guardado = usuario && (await this.cola.buscarBorrador(usuario.id, this.objetoId()));
    const leido = this.canal() !== 'MANUAL';
    this.origen.set(
      leido || !guardado ? { canal: this.canal(), firma: this.firma() } : { canal: guardado.canal, firma: guardado.firma },
    );
    if (!guardado) return;
    this.estado.set(guardado.estado);
    this.huevos.set(guardado.huevos);
    this.observaciones.set(guardado.observaciones);
    this.fotos.set(guardado.fotos.map((f) => ({ ...f, url: URL.createObjectURL(new Blob([f.bytes], { type: f.tipo })) })));
  }

  private async autoguardar(c: Pick<BorradorGuardado, 'estado' | 'huevos' | 'observaciones' | 'fotos'>): Promise<void> {
    const usuario = this.sesion.usuario();
    if (!usuario) return;
    try {
      if (!this.conContenido()) return await this.cola.quitarBorrador(usuario.id, this.objetoId());
      const { canal, firma } = this.origen();
      await this.cola.guardarBorrador({
        usuario: usuario.id, objetoId: this.objetoId(), nombre: this.titulo(), actualizado: Date.now(), canal, firma, ...c,
      });
    } catch (e) {
      this.errorGuardado.set(`No se pudo guardar el borrador. ${mensajeError(e)}`);
    }
  }

  /** Todo pasa por la cola: con o sin señal, primero queda en el teléfono. */
  private async encolar(b: Borrador, usuario: string): Promise<void> {
    const connected = await this.red.comprobar();
    const { canal, firma } = this.origen();
    await this.cola.agregar({
      id: this.id,
      usuario,
      nombre: this.titulo(),
      creado: Date.now(),
      datos: {
        id: this.id,
        objeto_id: this.objetoId(),
        ...(canal !== 'MANUAL' && { firma }),
        canal,
        timestamp: new Date().toISOString(),
        gps: b.gps!,
        formulario: { estado: b.estado!, huevos: b.huevos!, ...(b.observaciones && { observaciones: b.observaciones }) },
        capturada_offline: !connected,
      },
      fotos: this.contenido().fotos,
    });
  }

  private limpiar(): void {
    this.listo.set(false);
    this.id = crypto.randomUUID();
    this.huevos.set(null);
    this.observaciones.set('');
    this.estado.set(undefined);
    this.gps.set(undefined);
    this.intentado.set(false);
    this.errorGuardado.set('');
    this.guardando.set(false);
    for (const f of this.fotos()) URL.revokeObjectURL(f.url);
    this.fotos.set([]);
  }
}
