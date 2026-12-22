import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ActionSheetController, IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { analytics, arrowDown, arrowUp, camera, chevronDown, chevronUp, leaf, listOutline, rainy, remove, trendingDown, trendingUp } from 'ionicons/icons';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { CantonServicio, ResumenCanton, textoCanton } from '../core/canton';
import { fechaCorta } from '../core/frescura';
import { NOTA_PANEL, SemaforoServicio, textoIncertidumbre, textoRango, textosRazones } from '../core/semaforo';
import { ConfigMovilServicio } from '../core/config-movil';
import { UiBanner, UiBoton, UiChip, UiFila, UiSemaforo, UiSkeleton, UiTarjeta } from '../ui';
import { pedirCanton } from './elegir-canton';

/** Máximo «redondo» para la escala del rango: 0 a 150, 0 a 300... */
export const escalaDelRango = (superior: number): number => {
  const paso = superior <= 60 ? 10 : superior <= 300 ? 50 : 100;
  return Math.max(paso, Math.ceil((superior * 1.3) / paso) * paso);
};

/** Inicio del ciudadano: cómo está la semana, por qué, y qué puede hacer hoy. */
@Component({
  selector: 'app-inicio',
  imports: [EtiquetaSimulado, IonContent, IonIcon, UiBanner, UiBoton, UiChip, UiFila, UiSemaforo, UiSkeleton, UiTarjeta],
  styles: `
    .carga { display: grid; gap: var(--espacio-3); }
    .grupo { display: flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-2); }
    .detalle { display: grid; gap: var(--espacio-2); }
    button.enlace-mas { justify-self: start; }
  `,
  template: `
    <ion-content>
      <header class="ui-cabecera">
        <div>
          <h1>Inicio</h1>
          <p>Vigilancia del dengue en El Oro</p>
        </div>
      </header>
      <div class="ui-pagina">
        @if (semaforo.sinConexion() && semaforo.visto(); as visto) {
          <ui-banner tono="sinred" titulo="Sin conexión" accion="Reintentar" (accionar)="cargar()">
            Esto es lo último que se vio, el {{ fecha(visto) }}.
          </ui-banner>
        }

        @switch (semaforo.estado()) {
          @case ('cargando') {
            <ui-tarjeta aria-busy="true">
              <div class="carga">
                <ui-skeleton ancho="60%" alto="20px" />
                <ui-skeleton alto="120px" />
                <ui-skeleton ancho="80%" />
              </div>
            </ui-tarjeta>
          }
          @case ('sin-datos') {
            <ui-semaforo nivel="sin-datos" contexto="El Oro" guia="Cuando haya casos recientes publicados, aquí verás cómo está la semana. Mientras tanto, sigue revisando tu patio." />
          }
          @case ('sin-modelo') {
            <ui-semaforo nivel="sin-datos" contexto="El Oro" guia="La estimación de esta semana aún no está lista. Vuelve a intentar más tarde." />
          }
          @default {
            @if (datos(); as s) {
              <ui-semaforo [nivel]="s.nivel" [contexto]="'El Oro, semana ' + s.semana" [preliminar]="s.preliminar" />
            } @else {
              <ui-banner tono="error" titulo="No se pudo cargar" accion="Reintentar" (accionar)="cargar()">
                Revisa tu conexión e inténtalo de nuevo. Código {{ semaforo.codigo() }}.
              </ui-banner>
            }
          }
        }

        <button uiBoton principal type="button" (click)="ir('/ciudadano/reportar')">
          <ion-icon name="camera" aria-hidden="true" />
          Reportar un criadero
        </button>

        @if (datos(); as s) {
          @if (razones().length) {
            <ui-tarjeta titulo="¿Por qué este color?">
              <ul class="ui-razones">
                @for (r of razones(); track r.texto) {
                  <li><ion-icon [name]="r.icono" aria-hidden="true" />{{ r.texto }}</li>
                }
              </ul>
              <p class="ui-texto ui-suave">{{ incertidumbre() }}</p>
              <button uiBoton variante="texto" type="button" class="enlace-mas" [attr.aria-expanded]="nota()" (click)="nota.set(!nota())">
                ¿Cómo se relaciona con el panel?
                <ion-icon [name]="nota() ? 'chevron-up' : 'chevron-down'" aria-hidden="true" />
              </button>
              @if (nota()) {
                <p class="ui-texto ui-suave">{{ notaPanel }}</p>
              }
            </ui-tarjeta>
          }

          @if (rango(); as r) {
            <ui-tarjeta titulo="Próximas semanas">
              <p class="ui-texto">{{ r.frase }}</p>
              <div class="ui-rango" role="img" [attr.aria-label]="r.frase + ' En una escala de 0 a ' + r.escala + '.'">
                <span class="ui-rango__banda" [style.left.%]="r.desde" [style.width.%]="r.ancho"></span>
              </div>
              <div class="ui-rango__etiquetas"><span>0</span><span>{{ r.escala }}</span></div>
              <ui-chip>Estimación</ui-chip>
            </ui-tarjeta>
          }
        }

        @if (config.config().elNino === 'FUERTE') {
          <ui-tarjeta titulo="Este año hay El Niño fuerte">
            <p class="ui-texto">
              Suele traer más lluvias a la costa. Con más agua acumulada, los criaderos aparecen más fácil: revisa tu patio con más cuidado y
              vacía lo que se haya llenado después de cada lluvia.
            </p>
          </ui-tarjeta>
        }

        <ui-tarjeta [titulo]="canton.elegido() ? 'Tu cantón: ' + canton.elegido() : 'Tu cantón'">
          @if (!canton.elegido()) {
            <p class="ui-texto">Elige tu cantón para ver si las ovitrampas recogieron más o menos huevos que la semana pasada.</p>
            <button uiBoton variante="secundario" type="button" (click)="elegirCanton()">Elegir mi cantón</button>
          } @else {
            @if (cargaCanton()) {
              <ui-skeleton alto="48px" />
            } @else if (errorCanton()) {
              <p class="ui-texto">No se pudo cargar la información de tu cantón.</p>
              <button uiBoton variante="secundario" type="button" (click)="cargarCanton()">Reintentar</button>
            } @else if (resumen(); as c) {
              @if (c.origen && c.origen !== 'CAMPO') {
                <div class="grupo"><app-etiqueta-simulado /><span class="ui-texto ui-suave">Ovitrampas de demostración</span></div>
              }
              <div class="ui-flecha">
                @if (c.tendencia) {
                  <ion-icon [name]="c.tendencia === 'SUBE' ? 'arrow-up' : c.tendencia === 'BAJA' ? 'arrow-down' : 'remove'" aria-hidden="true" />
                }
                <p class="ui-texto">{{ textoCanton(c) }}</p>
              </div>
              @if (c.tendencia) {
                <p class="ui-texto ui-suave">Con {{ c.lecturas }} lecturas de ovitrampas esta semana.</p>
              }
            }
            <button uiBoton variante="texto" type="button" class="enlace-mas" (click)="elegirCanton()">Cambiar cantón</button>
          }
        </ui-tarjeta>

        <ui-tarjeta lista>
          <ui-fila icono="leaf" titulo="Mi patio" detalle="Lista semanal y recordatorio" enlace (click)="ir('/ciudadano/inicio/patio')" />
          <ui-fila icono="list-outline" titulo="Consejos de prevención" detalle="Qué revisar y cómo evitar picaduras" enlace (click)="ir('/ciudadano/inicio/prevencion')" />
        </ui-tarjeta>

        <p class="ui-texto ui-suave">
          AEDEX no ofrece diagnóstico ni consejo médico. Fuentes: Ministerio de Salud Pública y OpenDengue.
        </p>
      </div>
    </ion-content>
  `,
})
export class InicioPage {
  protected readonly semaforo = inject(SemaforoServicio);
  protected readonly canton = inject(CantonServicio);
  protected readonly config = inject(ConfigMovilServicio);
  private readonly router = inject(Router);
  private readonly hoja = inject(ActionSheetController);

  protected readonly notaPanel = NOTA_PANEL;
  protected readonly textoCanton = textoCanton;
  protected readonly nota = signal(false);
  protected readonly resumen = signal<ResumenCanton | null>(null);
  protected readonly cargaCanton = signal(false);
  protected readonly errorCanton = signal(false);
  protected readonly datos = this.semaforo.datos;
  protected readonly razones = computed(() => (this.datos() ? textosRazones(this.datos()!) : []));
  protected readonly incertidumbre = computed(() => (this.datos() ? textoIncertidumbre(this.datos()!) : ''));
  protected readonly rango = computed(() => {
    const s = this.datos();
    const frase = s && textoRango(s);
    if (!s?.rango || !frase) return null;
    const escala = escalaDelRango(s.rango.superior);
    return {
      frase,
      escala,
      desde: (s.rango.inferior / escala) * 100,
      ancho: Math.max(2, ((s.rango.superior - s.rango.inferior) / escala) * 100),
    };
  });

  constructor() {
    addIcons({ analytics, arrowDown, arrowUp, camera, chevronDown, chevronUp, leaf, listOutline, rainy, remove, trendingDown, trendingUp });
  }

  protected readonly fecha = fechaCorta;

  /** Ionic la llama cada vez que se abre la pestaña. */
  async ionViewWillEnter(): Promise<void> {
    await this.canton.cargar();
    await Promise.all([this.cargar(), this.cargarCanton()]);
  }

  protected async cargar(): Promise<void> {
    await this.semaforo.cargar();
  }

  protected async cargarCanton(): Promise<void> {
    const c = this.canton.elegido();
    this.errorCanton.set(false);
    if (!c) return void this.resumen.set(null);
    this.cargaCanton.set(true);
    try {
      this.resumen.set(await this.canton.resumen(c));
    } catch {
      this.resumen.set(null);
      this.errorCanton.set(true);
    } finally {
      this.cargaCanton.set(false);
    }
  }

  protected async elegirCanton(): Promise<void> {
    const c = await pedirCanton(this.hoja, this.canton.elegido());
    if (!c) return;
    await this.canton.elegir(c);
    await this.cargarCanton();
  }

  protected ir(ruta: string): void {
    void this.router.navigateByUrl(ruta);
  }
}
