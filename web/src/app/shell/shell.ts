import { Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { CANTONES, PROVINCIA } from '../core/cantones';
import { ContadorAlertas } from '../core/alertas';
import { Alerta } from '../core/alertas-api';
import { Canton } from '../core/canton';
import { Parroquias, TEXTO_CABECERA } from '../core/parroquias';
import { FlujoAlertas } from '../core/flujo-alertas';
import { Sesion } from '../core/sesion';
import { APARIENCIAS, Apariencia, Tema } from '../core/tema';
import { AvisoFlotante } from '../ui/aviso';
import { ChipSeveridad } from '../ui/chip-severidad';
import { Icono, NombreIcono } from '../ui/icono';
import { Logo } from '../ui/logo';
import { PieDemo } from '../ui/pie-demo';

const TEMAS: Record<Apariencia, { nombre: string; icono: NombreIcono }> = {
  sistema: { nombre: 'Sistema', icono: 'sistema' },
  claro: { nombre: 'Claro', icono: 'sol' },
  oscuro: { nombre: 'Oscuro', icono: 'luna' },
};
const PESTANAS: { ruta: string; texto: string; icono: NombreIcono }[] = [
  { ruta: '/', texto: 'Resumen', icono: 'resumen' },
  { ruta: '/pronostico', texto: 'Pronóstico', icono: 'pronostico' },
  { ruta: '/mapa', texto: 'Mapa', icono: 'mapa' },
  { ruta: '/ovitrampas', texto: 'Ovitrampas', icono: 'ovitrampas' },
  { ruta: '/tecnicos', texto: 'Técnicos', icono: 'tecnicos' },
  { ruta: '/inspecciones', texto: 'Inspecciones', icono: 'inspecciones' },
  { ruta: '/reportes', texto: 'Reportes', icono: 'reportes' },
  { ruta: '/alertas', texto: 'Alertas', icono: 'alertas' },
];
const USUARIOS = { ruta: '/usuarios', texto: 'Usuarios', icono: 'usuarios' as NombreIcono };

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, AvisoFlotante, ChipSeveridad, Icono, Logo, PieDemo],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  host: { '(document:click)': 'clicFuera($event)' },
})
export class Shell {
  protected readonly sesion = inject(Sesion);
  protected readonly tema = inject(Tema);
  protected readonly canton = inject(Canton);
  protected readonly parroquias = inject(Parroquias);
  protected readonly alertas = inject(ContadorAlertas);
  private readonly router = inject(Router);
  private readonly zonaUsuario = viewChild.required<ElementRef<HTMLElement>>('zonaUsuario');
  private readonly botonUsuario = viewChild.required<ElementRef<HTMLButtonElement>>('botonUsuario');
  private readonly zonaCanton = viewChild.required<ElementRef<HTMLElement>>('zonaCanton');
  private readonly botonCanton = viewChild.required<ElementRef<HTMLButtonElement>>('botonCanton');

  private readonly zonaParroquia = viewChild<ElementRef<HTMLElement>>('zonaParroquia');
  private readonly botonParroquia = viewChild<ElementRef<HTMLButtonElement>>('botonParroquia');

  private readonly dialogoInactividad = viewChild<ElementRef<HTMLElement>>('dialogoInactividad');

  protected readonly plegado = signal(false);
  protected readonly menu = signal(false);
  protected readonly menuCanton = signal(false);
  protected readonly textoCabecera = TEXTO_CABECERA;
  protected readonly menuParroquia = signal(false);
  protected readonly conParroquias = computed(() => this.canton.actual().id !== PROVINCIA);
  protected readonly nombreParroquia = computed(() => this.parroquias.elegida()?.etiqueta ?? 'todo el cantón');
  /** Usuarios, solo para quien administra; la ruta y el servidor lo comprueban aparte. */
  protected readonly pestanas = computed(() => (this.admin() ? [...PESTANAS, USUARIOS] : PESTANAS));
  protected readonly cantones = CANTONES;
  protected readonly temaActual = computed(() => TEMAS[this.tema.apariencia()]);
  private readonly siguiente = computed(() => APARIENCIAS[(APARIENCIAS.indexOf(this.tema.apariencia()) + 1) % APARIENCIAS.length]);
  protected readonly avisoTema = computed(() => `Tema: ${this.temaActual().nombre}. Cambiar a ${TEMAS[this.siguiente()].nombre}`);

  protected readonly admin = computed(() => this.sesion.usuario()?.rol === 'ADMIN');
  protected readonly rol = computed(() => (this.admin() ? 'Administración' : 'Supervisión'));
  /** En la barra cabe el nombre corto; el completo va en la etiqueta y en la lista. */
  protected readonly cantonCorto = computed(() => this.canton.actual().nombre.replace(' (provincia)', ''));
  protected readonly inicial = computed(() => this.sesion.usuario()?.email.charAt(0).toUpperCase() || '?');

  constructor() {
    let previo: Element | null = null;
    effect(() => {
      const dialogo = this.dialogoInactividad();
      if (dialogo) {
        previo = document.activeElement;
        dialogo.nativeElement.querySelector<HTMLElement>('button:last-of-type')?.focus();
      } else {
        (previo as HTMLElement | null)?.focus?.();
        previo = null;
      }
    });
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => {
        this.plegado.set(false);
        this.menu.set(false);
        this.menuCanton.set(false);
        this.menuParroquia.set(false);
        void this.alertas.actualizar();
      });
    void this.alertas.actualizar();
    const flujo = inject(FlujoAlertas);
    flujo.conectar();
    inject(DestroyRef).onDestroy(() => {
      flujo.cerrar();
      this.alertas.olvidar();
    });
  }

  protected verAlerta(a: Alerta): void {
    this.alertas.porAbrir.set(a);
    this.alertas.descartarAviso();
    void this.router.navigateByUrl('/alertas');
  }

  protected rotarTema(): void {
    this.tema.elegir(this.siguiente());
  }

  protected elegirCanton(id: string): void {
    this.canton.elegir(id);
    this.menuParroquia.set(false);
    this.cerrarCanton();
  }

  protected cerrarCanton(): void {
    if (!this.menuCanton()) return;
    this.menuCanton.set(false);
    this.botonCanton().nativeElement.focus();
  }

  /** La lista se pide la primera vez que se abre. */
  protected alternarParroquia(): void {
    this.menuParroquia.update((v) => !v);
    if (this.menuParroquia()) void this.parroquias.cargar();
  }

  protected elegirParroquia(codigo: string): void {
    this.parroquias.elegir(codigo);
    this.cerrarParroquia();
  }

  protected cerrarParroquia(): void {
    if (!this.menuParroquia()) return;
    this.menuParroquia.set(false);
    this.botonParroquia()?.nativeElement.focus();
  }

  protected saltar(e: Event, destino: HTMLElement): void {
    e.preventDefault(); // con <base href="/"> el ancla llevaría a la raíz
    destino.focus();
  }

  protected cerrarMenu(): void {
    if (!this.menu()) return;
    this.menu.set(false);
    this.botonUsuario().nativeElement.focus();
  }

  protected clicFuera(e: Event): void {
    const fuera = (zona: ElementRef<HTMLElement>) => !zona.nativeElement.contains(e.target as Node);
    if (this.menu() && fuera(this.zonaUsuario())) this.menu.set(false);
    if (this.menuCanton() && fuera(this.zonaCanton())) this.menuCanton.set(false);
    const parroquia = this.zonaParroquia();
    if (this.menuParroquia() && parroquia && fuera(parroquia)) this.menuParroquia.set(false);
  }

  /** Mantiene el foco dentro del diálogo de inactividad. */
  protected atraparFoco(e: Event): void {
    const k = e as KeyboardEvent;
    if (k.key !== 'Tab') return;
    const botones = Array.from(this.dialogoInactividad()?.nativeElement.querySelectorAll<HTMLElement>('button') ?? []);
    if (!botones.length) return;
    const primero = botones[0];
    const ultimo = botones[botones.length - 1];
    if (k.shiftKey && document.activeElement === primero) {
      k.preventDefault();
      ultimo.focus();
    } else if (!k.shiftKey && document.activeElement === ultimo) {
      k.preventDefault();
      primero.focus();
    }
  }

  protected salir(): void {
    this.sesion.salir();
    void this.router.navigateByUrl('/login');
  }
}
