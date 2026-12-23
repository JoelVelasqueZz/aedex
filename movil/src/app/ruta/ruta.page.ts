import { Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonIcon, IonInput, IonModal, IonRefresher, IonRefresherContent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircle, checkmarkCircle, chevronDown, cloudOfflineOutline, helpCircleOutline, navigateOutline, scan, searchOutline, timeOutline } from 'ionicons/icons';
import { Aviso } from '../componentes/aviso';
import { IndicadorPendientes } from '../componentes/indicador-pendientes';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { Pendiente } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { distanciaMetros, Posicion } from '../core/geo';
import { Demo } from '../core/demo/demo';
import { CENTRO_DEMO } from '../core/demo/demo-datos';
import { ComoLlegar } from '../core/como-llegar';
import { fechaCorta } from '../core/frescura';
import { Lecturas, sinLectura, textoAtraso, textoUltima } from '../core/lecturas';
import { Preferencias } from '../core/preferencias';
import { AvisoSinLectura } from './aviso-sin-lectura';
import { codigoError, mensajeError } from '../core/mensajes';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { Visitas } from '../core/visitas';
import { NombresZona, Zonas, nombreZona } from '../core/zonas';
import { obtenerGps } from '../inspeccion/dispositivo';
import { UiBoton, UiProgreso, UiSegmentos, UiSkeleton, UiVacio, type OpcionSegmento } from '../ui';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { CoberturaSemana } from './cobertura-semana';
import { EstadoTrampa, distanciaLegible, estadoTrampa, filtrar, progreso, tipoLegible } from './progreso';
import { sectoresDe } from './sectores';
import { Candidata, enOrden, puntoCardinal, rumbo } from './siguiente';

const ESTADOS = {
  PENDIENTE: { texto: 'Pendiente', icono: 'time-outline', clase: '' },
  VISITADA: { texto: 'Visitada', icono: 'checkmark-circle', clase: 'bien' },
  RECHAZADA: { texto: 'Rechazada', icono: 'alert-circle', clase: 'mal' },
} as const;

const FILTROS: OpcionSegmento[] = [
  { valor: '', etiqueta: 'Todas' },
  { valor: 'PENDIENTE', etiqueta: 'Pendientes' },
  { valor: 'VISITADA', etiqueta: 'Visitadas' },
  { valor: 'RECHAZADA', etiqueta: 'Rechazadas' },
];

const SIMULADO = /\s*\(simulad[oa]\)$/i;
const MAXIMO_ATRASADAS = 5;
const DESPUES = 3;
/** Lo que se espera al GPS antes de proponer una sin él. */
const ESPERA_GPS = 4000;

/** Las de demostración llevan el sector y un número en el código: se leen mejor como lugar, igual que en el panel. */
const numeroSimulada = (nombre: string) => (/^SIM-/i.test(nombre) ? Number(nombre.split('-').at(-1)) || null : null);

/** Las curvas de nivel de la marca, cada vez más abiertas, para el fondo de la escena. */
const CURVAS = [1.7, 2.5, 3.5, 4.8, 6.4, 8.4, 10.8, 13.6].map((k) => {
  const x = (n: number) => (268 + (n - 16) * k * 1.5).toFixed(1);
  const y = (n: number) => (92 + (n - 16) * k * 0.98 + k * 5).toFixed(1);
  return `M${x(3.6)} ${y(27.2)}C${x(8)} ${y(21.4)} ${x(9.4)} ${y(5)} ${x(15.7)} ${y(5)}S${x(22.6)} ${y(19.6)} ${x(28.4)} ${y(27.2)}`;
});

/** Pantalla «Hoy»: a qué ovitrampa ir ahora, cuánto falta y, plegado, el resto de la ruta. */
@Component({
  selector: 'app-ruta',
  imports: [
    Aviso,
    RouterLink,
    RotuloDemo,
    IndicadorPendientes,
    CoberturaSemana,
    EtiquetaSimulado,
    IonButton, IonContent, IonIcon, IonInput, IonModal, IonRefresher, IonRefresherContent,
    UiBoton, UiProgreso, UiSegmentos, UiSkeleton, UiVacio,
  ],
  templateUrl: 'ruta.page.html',
  styleUrl: 'ruta.page.scss',
})
export class RutaPage {
  private readonly trampas = inject(Trampas);
  private readonly zonasApi = inject(Zonas);
  private readonly visitas = inject(Visitas);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly sincronizador = inject(Sincronizador);
  private readonly demo = inject(Demo);
  private readonly llegar = inject(ComoLlegar);
  protected readonly red = inject(Red);
  readonly lecturas = inject(Lecturas);

  readonly filtros = FILTROS;
  protected readonly curvas = CURVAS;
  private readonly preferencias = inject(Preferencias);
  private readonly avisoLectura = inject(AvisoSinLectura);
  readonly diasLimite = this.preferencias.diasSinLectura;
  readonly fechaCopia = fechaCorta;
  readonly ayuda = signal(false);
  readonly lista = signal<Trampa[]>([]);
  private readonly nombres = signal<NombresZona>({});
  private readonly visitadas = signal<ReadonlySet<string>>(new Set());
  private readonly cola = signal<Pendiente[]>([]);
  private readonly posicion = signal<Posicion | null>(null);
  private readonly ubicando = signal(true);
  readonly conUbicacion = computed(() => this.posicion() !== null);
  /** Hasta tener la ruta y la ubicación (o cansarse de esperarla) no se propone nada: así la propuesta no salta. */
  readonly buscando = computed(() => this.cargando() || (this.ubicando() && this.lista().length > 0));
  private readonly saltos = signal(0);
  readonly verAtrasadas = signal(false);
  readonly verRuta = signal(false);
  readonly zona = signal('');
  readonly estado = signal<EstadoTrampa | ''>('');
  readonly codigo = signal('');
  private readonly semanal = viewChild(CoberturaSemana);
  readonly cargando = signal(true);
  readonly sinConexion = signal(false);
  readonly error = signal('');

  readonly hoy = new Intl.DateTimeFormat('es-EC', { weekday: 'long', day: 'numeric', month: 'short' }).format(new Date());

  private readonly items = computed(() =>
    this.lista().map((trampa) => {
      const estado = estadoTrampa(trampa.objeto_id, this.visitadas(), this.cola());
      const [lng, lat] = trampa.ubicacion.coordinates;
      const aqui = this.posicion();
      return {
        trampa,
        estado,
        chip: ESTADOS[estado],
        nombre: nombreTrampa(trampa),
        tipo: tipoLegible(trampa.tipo),
        distancia: distanciaLegible(aqui && distanciaMetros(aqui, { lat, lng })),
      };
    }),
  );
  readonly visibles = computed(() => filtrar(this.items(), { zona: '', estado: this.estado(), codigo: this.codigo() }));
  readonly avance = computed(() => progreso(this.items().map((i) => i.estado)));
  readonly sectores = computed(() => sectoresDe(this.items(), (z) => this.sector(z)));
  /** Sectores de demostración: la pantalla lleva una sola etiqueta y los nombres quedan limpios. */
  readonly simulada = computed(() => this.lista().some((t) => SIMULADO.test(nombreZona(this.nombres(), t.zona_id))));
  /** La ruta plegada por sector; al buscar o filtrar por estado se abren solo los que tienen algo. */
  readonly grupos = computed(() => {
    const filtra = !!this.codigo().trim() || !!this.estado();
    return this.sectores()
      .map((s) => ({ ...s, abierto: filtra || this.zona() === s.id || this.sectores().length === 1, items: this.visibles().filter((i) => i.trampa.zona_id === s.id) }))
      .filter((s) => s.items.length);
  });

  readonly orden = computed(() => enOrden(this.items(), this.lecturas.lista(), this.posicion(), new Date()));
  private readonly propuestas = computed(() => {
    const o = this.orden();
    const n = o.length ? this.saltos() % o.length : 0;
    return [...o.slice(n), ...o.slice(0, n)].slice(0, DESPUES + 1).map((c, i) => this.describir(c, i === 0 && n > 0));
  });
  readonly siguiente = computed(() => this.propuestas()[0]);
  readonly despues = computed(() => this.propuestas().slice(1));

  /** Con el dato del servidor hay una sola barra, la de la semana; lo de hoy va en texto. */
  readonly conSemana = computed(() => {
    const e = this.semanal()?.estado();
    return !!e && typeof e === 'object' && !!e.visitadas;
  });

  readonly rechazadas = computed(() => this.sincronizador.rechazadas());

  private readonly atrasadas = computed(() => sinLectura(this.lecturas.lista(), this.preferencias.diasSinLectura(), new Date()));
  readonly cuantasAtrasadas = computed(() => this.atrasadas().length);
  readonly masAtrasadas = computed(() => Math.max(0, this.atrasadas().length - MAXIMO_ATRASADAS));
  readonly atrasadasVista = computed(() =>
    this.atrasadas()
      .slice(0, MAXIMO_ATRASADAS)
      .map((l) => ({
        objeto_id: l.objeto_id,
        nombre: nombreTrampa({ objeto_id: l.objeto_id, nombre: l.nombre ?? undefined }),
        zona: this.sector(l.zona_id),
        hace: textoAtraso(l),
      })),
  );

  constructor() {
    // El aviso local de «sin lectura» se rehace cada vez que cambia la cuenta de trampas atrasadas
    effect(() => {
      const n = this.atrasadas().length;
      const dias = this.preferencias.diasSinLectura();
      untracked(() => void this.avisoLectura.sincronizar(n, dias));
    });
    addIcons({ alertCircle, checkmarkCircle, chevronDown, cloudOfflineOutline, helpCircleOutline, navigateOutline, scan, searchOutline, timeOutline });
    // El envío en segundo plano puede cambiar una trampa a rechazada
    effect(() => {
      this.sincronizador.pendientes();
      this.sincronizador.rechazadas();
      untracked(() => {
        void this.marcar();
        void this.semanal()?.cargar();
      });
    });
    // La cobertura aparece con la ruta y con conexión: se pide cuando ya está en pantalla
    effect(() => {
      const c = this.semanal();
      if (c && !c.estado()) untracked(() => void c.cargar());
    });
  }

  private sector(id: string): string {
    return nombreZona(this.nombres(), id).replace(SIMULADO, '');
  }

  private describir({ trampa, dias, metros, leidaEstaSemana }: Candidata, saltada: boolean) {
    const [lng, lat] = trampa.ubicacion.coordinates;
    const aqui = this.posicion();
    const grados = aqui ? rumbo(aqui, { lat, lng }) : 0;
    const zona = this.sector(trampa.zona_id);
    const nombre = nombreTrampa(trampa);
    const numero = numeroSimulada(nombre);
    return {
      id: trampa.objeto_id,
      trampa,
      nombre: numero ? `${zona}, ovitrampa ${numero}` : nombre,
      lugar: numero ? nombre : trampa.tipo === 'OVITRAMPA' ? zona : `${tipoLegible(trampa.tipo)}, ${zona}`,
      lectura: dias === undefined ? '' : dias === null ? 'Nunca leída' : `Leída ${textoUltima(dias)}`,
      motivo: leidaEstaSemana ? 'Ya leída esta semana' : saltada ? 'Otra por leer' : aqui ? (dias === undefined ? 'La más cercana por leer' : 'La más cercana sin leer esta semana') : dias === undefined ? 'Siguiente por leer' : 'Sin tu ubicación, la más atrasada',
      distancia: distanciaLegible(metros),
      grados,
      haciaDonde: `al ${puntoCardinal(grados)}`,
    };
  }

  /** «Ver otra»: pasa a la siguiente propuesta y, al terminar, vuelve a la primera. */
  otra(): void {
    this.saltos.update((n) => n + 1);
  }

  proponer(id: string): void {
    this.saltos.set(Math.max(0, this.orden().findIndex((c) => c.trampa.objeto_id === id)));
    document.querySelector('app-ruta .escena')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }

  comoLlegar(t: Trampa): void {
    const [lng, lat] = t.ubicacion.coordinates;
    void this.llegar.abrir({ lat, lng }, { aproximada: false });
  }

  async ionViewWillEnter(): Promise<void> {
    this.saltos.set(0);
    void this.ubicar();
    void this.semanal()?.cargar();
    void this.lecturas.cargar();
    await Promise.all([this.cargar(), this.marcar(), this.sincronizador.contar()]);
  }

  async refrescar(evento: CustomEvent): Promise<void> {
    void this.ubicar();
    void this.semanal()?.cargar();
    void this.lecturas.cargar();
    await this.cargar();
    (evento.target as HTMLIonRefresherElement).complete();
  }

  async cargar(): Promise<void> {
    this.error.set('');
    try {
      const [{ lista, sinConexion }, nombres] = await Promise.all([this.trampas.cargar(), this.zonasApi.cargar()]);
      this.nombres.set(nombres);
      this.lista.set(lista);
      this.sinConexion.set(sinConexion);
      if (!lista.some((t) => t.zona_id === this.zona())) this.zona.set('');
    } catch (e) {
      this.error.set(`${mensajeError(e)} (${codigoError(e)})`);
    } finally {
      this.cargando.set(false);
    }
  }

  private async marcar(): Promise<void> {
    const usuario = this.sesion.usuario()?.id;
    if (!usuario) return;
    const [visitadas, cola] = await Promise.all([this.visitas.deHoy(usuario), this.sincronizador.propias()]);
    this.visitadas.set(visitadas);
    this.cola.set(cola);
  }

  /** La distancia es orientativa: sin GPS la lista se ve igual, sin ella. */
  private async ubicar(): Promise<void> {
    const cansarse = setTimeout(() => this.ubicando.set(false), ESPERA_GPS);
    try {
      this.posicion.set(this.demo.datos() ? CENTRO_DEMO : await obtenerGps());
    } catch {
      this.posicion.set(null);
    } finally {
      clearTimeout(cansarse);
      this.ubicando.set(false);
    }
  }

  quitarFiltros(): void {
    this.zona.set('');
    this.estado.set('');
    this.codigo.set('');
  }

  verSector(id: string): void {
    this.zona.set(this.zona() === id ? '' : id);
  }

  /** Desde «Sin lectura»: la lectura manual de esa ovitrampa. */
  abrir(objetoId: string): void {
    void this.router.navigate(['/inspeccion', objetoId], { queryParams: { canal: 'MANUAL' } });
  }

  inspeccionar(t: Trampa): void {
    void this.router.navigate(['/inspeccion', t.objeto_id], { queryParams: { canal: 'MANUAL' } });
  }
}
