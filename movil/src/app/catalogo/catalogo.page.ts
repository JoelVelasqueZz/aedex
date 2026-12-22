import { DOCUMENT } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  analytics, camera, cameraOutline, cloudUploadOutline, home, homeOutline, moonOutline, speedometerOutline, sunnyOutline, today, todayOutline,
  settingsOutline,
} from 'ionicons/icons';
import {
  UiBanner, UiBoton, UiCampo, UiChip, UiFila, UiInterruptor, UiPestanas, UiProgreso, UiSegmentos, UiSemaforo, UiSkeleton, UiSparkline,
  UiTarjeta, UiVacio, type Ilustracion, type NivelSemaforo, type OpcionSegmento, type Pestana,
} from '../ui';
import { aplicarParametros, aplicarVista, leerVista, type Letra } from './control';

const COLORES = [
  'fondo', 'superficie', 'elevada', 'borde', 'texto', 'titulo', 'suave', 'acento', 'acento-fondo', 'ok-fondo', 'aviso-fondo', 'peligro-fondo',
  'sem-verde-agua', 'sem-amarillo-agua', 'sem-naranja-agua', 'sem-rojo-agua',
];
const LETRAS = [
  ['cifra', 'Cifra 40'], ['cifra-s', 'Título de pantalla 28'], ['titulo', 'Título 24'], ['seccion', 'Sección 20'], ['subtitulo', 'Subtítulo 16'],
  ['texto', 'Cuerpo 14'], ['etiqueta', 'Etiqueta 12'],
] as const;

/** Catálogo del sistema de diseño (solo desarrollo): cada componente, en el tema y el tamaño elegidos arriba. */
@Component({
  selector: 'app-catalogo',
  imports: [
    IonContent, IonIcon, UiBanner, UiBoton, UiCampo, UiChip, UiFila, UiInterruptor, UiPestanas, UiProgreso, UiSegmentos, UiSemaforo, UiSkeleton,
    UiSparkline, UiTarjeta, UiVacio,
  ],
  template: `
    <ion-content>
      <header class="ui-cabecera">
        <div>
          <h1>Catálogo de diseño</h1>
          <p>Solo en desarrollo. Tema, letra y contraste se aplican a toda la página.</p>
        </div>
      </header>
      <div class="ui-pagina ui-catalogo">
        <ui-tarjeta>
          <ui-segmentos etiqueta="Tema" [opciones]="temas" [valor]="oscuro() ? 'oscuro' : 'claro'" (valorChange)="oscuro.set($event === 'oscuro')" />
          <ui-segmentos etiqueta="Tamaño de letra" [opciones]="letras" [valor]="letra()" (valorChange)="letra.set($any($event))" />
        </ui-tarjeta>
        <ui-tarjeta lista>
          <ui-interruptor titulo="Alto contraste" [(marcado)]="contraste" />
          <ui-interruptor titulo="Reducir animaciones" [(marcado)]="quieto" />
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Pantallas montadas</h2>
        <ui-tarjeta lista>
          <ui-fila icono="home-outline" titulo="Inicio del ciudadano" detalle="Semáforo, razones, rango y tu cantón" enlace (click)="ir('inicio')" />
          <ui-fila icono="today-outline" titulo="Resumen del día del técnico" detalle="Por leer, sin lectura, cola y ruta" enlace (click)="ir('hoy')" />
          <ui-fila icono="settings-outline" titulo="Configuración" detalle="Cuenta, apariencia, privacidad" enlace (click)="ir('configuracion')" />
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Semáforo</h2>
        @for (n of niveles; track n) {
          <ui-semaforo [nivel]="n" contexto="El Oro, semana 48" [preliminar]="n === 'rojo'" [estimacion]="n === 'amarillo'" />
        }

        <h2 class="ui-titulo-seccion">Color</h2>
        <ui-tarjeta>
          <div class="ui-muestras">
            @for (c of colores; track c) {
              <div class="ui-muestra"><span [style.background]="'var(--' + c + ')'"></span>{{ c }}</div>
            }
          </div>
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Tipografía</h2>
        <ui-tarjeta>
          <ul class="ui-escala">
            @for (l of escala; track l[0]) {
              <li [style.font-size]="'var(--letra-' + l[0] + ')'" [style.font-weight]="l[0] === 'texto' || l[0] === 'etiqueta' ? 400 : 700">{{ l[1] }}</li>
            }
          </ul>
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Botones</h2>
        <ui-tarjeta>
          <button uiBoton principal type="button"><ion-icon name="camera" aria-hidden="true" />Acción principal</button>
          <button uiBoton variante="secundario" type="button">Secundaria</button>
          <button uiBoton variante="suave" type="button">Suave</button>
          <button uiBoton variante="peligro" type="button">Peligro</button>
          <button uiBoton variante="texto" type="button">Texto</button>
          <button uiBoton type="button" disabled>Desactivado</button>
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Lista, interruptor y chips</h2>
        <ui-tarjeta lista>
          <ui-fila icono="cloud-upload-outline" titulo="Fila con valor" detalle="Detalle de una línea" valor="14:05" />
          <ui-fila icono="analytics" titulo="Fila que lleva a otra pantalla" enlace />
          <ui-interruptor titulo="Interruptor" detalle="Toda la fila se toca" [(marcado)]="uno" />
          <ui-interruptor titulo="Interruptor apagado" [(marcado)]="dos" />
        </ui-tarjeta>
        <div class="ui-reinicio">
          <ui-chip>Neutro</ui-chip><ui-chip tono="acento">Acento</ui-chip><ui-chip tono="ok">Enviado</ui-chip>
          <ui-chip tono="aviso" icono="warning">SIMULADO</ui-chip><ui-chip tono="peligro">Rechazado</ui-chip>
        </div>

        <h2 class="ui-titulo-seccion">Campo</h2>
        <ui-tarjeta>
          <ui-campo etiqueta="Correo" tipo="email" marcador="nombre@ejemplo.ec" ayuda="No lo compartimos con nadie." [(valor)]="correo" />
          <ui-campo etiqueta="Contraseña" tipo="password" error="Escribe al menos 8 caracteres." />
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Banners</h2>
        <ui-banner tono="info" titulo="Actualización disponible">Hay una versión nueva de AEDEX.</ui-banner>
        <ui-banner tono="ok">Reporte enviado. Lo revisaremos pronto.</ui-banner>
        <ui-banner tono="alerta" titulo="Datos desactualizados" accion="Actualizar">Última actualización: 15/12/2026.</ui-banner>
        <ui-banner tono="error" titulo="No se pudo enviar (E-201)" accion="Reintentar">Se guardó en tu teléfono.</ui-banner>
        <ui-banner tono="sinred">Sin conexión · 2 pendientes</ui-banner>

        <h2 class="ui-titulo-seccion">Cargando</h2>
        <ui-tarjeta>
          <ui-skeleton ancho="40%" alto="20px" />
          <ui-skeleton alto="14px" />
          <ui-skeleton ancho="80%" alto="14px" />
          <ui-skeleton alto="96px" />
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Estados vacíos</h2>
        @for (v of vacios; track v[0]) {
          <ui-tarjeta>
            <ui-vacio [ilustracion]="v[0]" [titulo]="v[1]" [texto]="v[2]">
              <button uiBoton variante="suave" type="button">{{ v[3] }}</button>
            </ui-vacio>
          </ui-tarjeta>
        }

        <h2 class="ui-titulo-seccion">Gráficos pequeños</h2>
        <ui-tarjeta>
          <ui-sparkline [valores]="[12, 18, 15, 22, 30, 28, 41, 47]" etiqueta="Positividad de ovitrampas, ocho semanas" />
          <ui-progreso [valor]="0.62" etiqueta="Avance de la ruta" />
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Pestañas</h2>
        <ui-tarjeta lista>
          <ui-pestanas [pestanas]="pestanas" [activa]="activa()" (elegida)="activa.set($event)" />
        </ui-tarjeta>
      </div>
    </ion-content>
  `,
})
export class CatalogoPage {
  private readonly doc = inject(DOCUMENT);
  private readonly router = inject(Router);
  protected readonly temas: OpcionSegmento[] = [
    { valor: 'claro', etiqueta: 'Claro', icono: 'sunny-outline' },
    { valor: 'oscuro', etiqueta: 'Oscuro', icono: 'moon-outline' },
  ];
  protected readonly letras: OpcionSegmento[] = [
    { valor: 'normal', etiqueta: 'Normal' },
    { valor: 'grande', etiqueta: 'Grande' },
    { valor: 'muy-grande', etiqueta: 'Muy grande' },
  ];
  protected readonly niveles: NivelSemaforo[] = ['verde', 'amarillo', 'naranja', 'rojo', 'sin-datos'];
  protected readonly colores = COLORES;
  protected readonly escala = LETRAS;
  protected readonly vacios: [Ilustracion, string, string, string][] = [
    ['reportes', 'Aún no hay reportes', 'Cuando reportes un criadero, aquí verás cómo avanza.', 'Hacer mi primer reporte'],
    ['cola', 'Todo está enviado', 'No tienes nada pendiente en este teléfono.', 'Ver lo enviado'],
    ['sin-red', 'Sin conexión', 'Puedes seguir trabajando. Se enviará cuando vuelva la señal.', 'Reintentar'],
    ['sin-resultados', 'Sin resultados', 'Prueba con otro filtro o con otra fecha.', 'Quitar filtros'],
    ['error', 'No se pudo cargar (E-101)', 'Revisa tu conexión e inténtalo de nuevo.', 'Reintentar'],
  ];
  protected readonly pestanas: Pestana[] = [
    { id: 'inicio', etiqueta: 'Inicio', icono: 'home-outline', iconoActivo: 'home' },
    { id: 'hoy', etiqueta: 'Hoy', icono: 'today-outline', iconoActivo: 'today' },
    { id: 'reportar', etiqueta: 'Reportar', icono: 'camera-outline', iconoActivo: 'camera', insignia: 3 },
  ];
  protected readonly activa = signal('inicio');
  protected readonly oscuro = signal(false);
  protected readonly letra = signal<Letra>('normal');
  protected readonly contraste = signal(false);
  protected readonly quieto = signal(false);
  protected readonly uno = signal(true);
  protected readonly dos = signal(false);
  protected readonly correo = signal('');

  constructor() {
    aplicarParametros(this.doc, inject(ActivatedRoute).snapshot.queryParamMap);
    const v = leerVista(this.doc);
    this.oscuro.set(v.oscuro);
    this.letra.set(v.letra);
    this.contraste.set(v.contraste);
    this.quieto.set(v.sinMovimiento);
    effect(() =>
      aplicarVista(this.doc, { oscuro: this.oscuro(), letra: this.letra(), contraste: this.contraste(), sinMovimiento: this.quieto() }),
    );
    addIcons({
      analytics, camera, cameraOutline, cloudUploadOutline, home, homeOutline, moonOutline, settingsOutline, speedometerOutline, sunnyOutline,
      today, todayOutline,
    });
  }

  protected ir(pantalla: string): void {
    void this.router.navigate(['/catalogo', pantalla], { queryParamsHandling: 'preserve' });
  }
}
