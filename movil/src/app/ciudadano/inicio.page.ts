import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ActionSheetController, IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { analyticsOutline, arrowDownOutline, arrowUpOutline, bulbOutline, cameraOutline, chevronDown, chevronUp, leafOutline, listOutline, rainyOutline, removeOutline, trendingDownOutline, trendingUpOutline } from 'ionicons/icons';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { CantonServicio, ResumenCanton, textoCanton } from '../core/canton';
import { fechaCorta } from '../core/frescura';
import { diasDeSemana, semanaDe } from '../core/semana';
import { NOTA_COLOR, SemaforoServicio, estimacionVencida, textoEsperado, textoIncertidumbre, textoLejania, textoRango, textosRazones } from '../core/semaforo';
import { ConfigMovilServicio } from '../core/config-movil';
import { Simulado } from '../core/simulado';
import { UiBanner, UiBoton, UiFila, UiLogo, UiSemaforo, UiSkeleton } from '../ui';
import { pedirCanton } from './elegir-canton';

/** Máximo «redondo» para la escala del rango: 0 a 150, 0 a 300... */
export const escalaDelRango = (superior: number): number => {
  const paso = superior <= 60 ? 10 : superior <= 300 ? 50 : 100;
  return Math.max(paso, Math.ceil((superior * 1.3) / paso) * paso);
};

/** Inicio del ciudadano: cómo está la semana, por qué, y qué puede hacer hoy. */
@Component({
  selector: 'app-inicio',
  imports: [EtiquetaSimulado, IonContent, IonIcon, UiBanner, UiBoton, UiFila, UiLogo, UiSemaforo, UiSkeleton],
  styles: `
    .marca { display: flex; align-items: center; gap: var(--espacio-2); padding: var(--espacio-3) var(--espacio-5) 0; color: var(--titulo); }
    .marca ui-logo { width: 26px; height: 26px; }
    .marca h1 { margin: 0; font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); }
    .aviso { display: block; margin: var(--espacio-3) var(--espacio-5) 0; }
    .carga { display: grid; gap: var(--espacio-3); padding: var(--espacio-3) var(--espacio-5) 0; }
    .cuerpo { display: grid; gap: var(--espacio-6); padding: var(--espacio-5) var(--espacio-5) calc(var(--espacio-7) * 2); }
    section { display: grid; gap: var(--espacio-3); }
    h2 { margin: 0; font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); }
    .titulo { display: flex; align-items: center; justify-content: space-between; }
    .titulo button, .relacion { margin-inline: calc(-1 * var(--espacio-3)); }
    .rango { margin: 0; font-size: var(--letra-cuerpo); line-height: 1.4; }
    .enlaces { gap: 0; border-top: 1px solid var(--borde); }
    .enlaces ui-fila { --espacio-4: 0px; }
    .pie { gap: var(--espacio-1); }
  `,
  template: `
    <ion-content>
      <header class="marca"><ui-logo /><h1>El dengue en El Oro</h1></header>
      @if (semaforo.sinConexion() && semaforo.visto(); as visto) {
        <ui-banner class="aviso" tono="sinred" titulo="Sin conexión" accion="Reintentar" (accionar)="cargar()">
          Esto es lo último que se vio, el {{ fecha(visto) }}.
        </ui-banner>
      }

      @switch (semaforo.estado()) {
        @case ('cargando') {
          <div class="carga" role="status" aria-label="Cargando la situación de la semana">
            <ui-skeleton ancho="40%" />
            <ui-skeleton ancho="85%" alto="64px" />
            <ui-skeleton ancho="64%" alto="210px" />
          </div>
        }
        @case ('sin-datos') {
          <ui-semaforo nivel="sin-datos" contexto="El Oro" guia="Cuando haya casos recientes publicados, aquí verás cómo está la semana. Mientras tanto, sigue revisando tu patio." />
        }
        @case ('sin-modelo') {
          <ui-semaforo nivel="sin-datos" contexto="El Oro" guia="La estimación de esta semana aún no está lista. Vuelve a intentar más tarde." />
        }
        @default {
          @if (datos(); as s) {
            <ui-semaforo [nivel]="s.nivel" [contexto]="contexto()" [preliminar]="s.preliminar" />
          } @else {
            <ui-banner class="aviso" tono="error" titulo="No se pudo cargar" accion="Reintentar" (accionar)="cargar()">
              Revisa tu conexión e inténtalo de nuevo.
            </ui-banner>
          }
        }
      }

      <div class="cuerpo">
        <button uiBoton principal type="button" (click)="ir('/ciudadano/reportar')">
          <ion-icon name="camera-outline" aria-hidden="true" />
          Reportar un criadero
        </button>

        @if (datos(); as s) {
          @if (razones().length) {
            <section>
              <h2>¿Por qué este nivel?</h2>
              <ul class="ui-razones">
                @for (r of razones(); track r.texto) {
                  <li><ion-icon [name]="r.icono" aria-hidden="true" />{{ r.texto }}</li>
                }
              </ul>
              <button uiBoton variante="texto" type="button" class="relacion" [attr.aria-expanded]="nota()" (click)="nota.set(!nota())">
                ¿Con qué se compara este color?
                <ion-icon [name]="nota() ? 'chevron-up' : 'chevron-down'" aria-hidden="true" />
              </button>
              @if (nota()) {
                <p class="ui-texto ui-suave">{{ notaColor }}</p>
              }
            </section>
          }

          @if (vencida(); as hasta) {
            <section>
              <h2>Sin estimación para esta semana</h2>
              <p class="ui-texto">La última llegaba hasta la semana {{ hasta }}. Habrá una nueva cuando se publiquen más casos.</p>
            </section>
          } @else if (rango(); as r) {
            <section>
              <h2>{{ tituloRango() }}</h2>
              <p class="rango">{{ r.frase }}</p>
              @if (lejania(); as aviso) {
                <p class="ui-texto lejania"><strong>{{ aviso }}</strong></p>
              }
              @if (r.margen) {
                <p class="ui-texto">{{ r.margen }}</p>
              }
              <div>
                <div class="ui-rango" role="img" [attr.aria-label]="r.frase + ' ' + r.margen + ' En una escala de 0 a ' + r.escala + '.'">
                  <span class="ui-rango__banda" [style.left.%]="r.desde" [style.width.%]="r.ancho"></span>
                  @if (r.marca !== null) {
                    <span class="ui-rango__marca" [style.left.%]="r.marca"></span>
                  }
                </div>
                <div class="ui-rango__etiquetas ui-rango__etiquetas--cenidas" [style.margin-left.%]="r.desde" [style.width.%]="r.ancho"><span>{{ r.inferior }}</span><span>{{ r.superior }}</span></div>
              </div>
              <p class="ui-texto ui-suave">{{ incertidumbre() }}</p>
            </section>
          }
        }

        <section>
          <div class="titulo">
            <h2>{{ canton.elegido() ? 'Tu cantón: ' + canton.elegido() : 'Tu cantón' }}</h2>
            @if (canton.elegido()) {
              <button uiBoton variante="texto" type="button" aria-label="Cambiar cantón" (click)="elegirCanton()">Cambiar</button>
            }
          </div>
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
              <div class="ui-flecha">
                @if (c.tendencia) {
                  <ion-icon [name]="c.tendencia === 'SUBE' ? 'arrow-up-outline' : c.tendencia === 'BAJA' ? 'arrow-down-outline' : 'remove-outline'" aria-hidden="true" />
                }
                <p class="ui-texto">{{ textoCanton(c) }}</p>
              </div>
              @let deDemo = !!c.origen && c.origen !== 'CAMPO' && simulado.visible();
              @if (c.tendencia || deDemo) {
                <p class="ui-texto ui-suave">
                  {{ c.tendencia ? 'Con ' + c.lecturas + ' lecturas' : 'Ovitrampas' }}{{ deDemo ? ' de demostración.' : ' de ovitrampas esta semana.' }}
                  @if (deDemo) { <app-etiqueta-simulado /> }
                </p>
              }
            }
          }
        </section>

        @if (config.config().elNino === 'FUERTE') {
          <section>
            <h2>Este año hay El Niño fuerte</h2>
            <p class="ui-texto">
              Suele traer más lluvias a la costa. Con más agua acumulada, los criaderos aparecen más fácil: revisa tu patio con más cuidado y
              vacía lo que se haya llenado después de cada lluvia.
            </p>
          </section>
        }

        <section class="enlaces">
          <ui-fila icono="leaf-outline" titulo="Mi patio" detalle="Lista semanal y recordatorio" enlace (click)="ir('/ciudadano/inicio/patio')" />
          <ui-fila icono="bulb-outline" titulo="Consejos de prevención" detalle="Qué revisar y cómo evitar picaduras" enlace (click)="ir('/ciudadano/inicio/prevencion')" />
        </section>

        <section class="pie">
          <p class="ui-texto ui-suave">
            AEDEX no ofrece diagnóstico ni consejo médico. Fuentes: Ministerio de Salud Pública y OpenDengue.
          </p>
        </section>
      </div>
    </ion-content>
  `,
})
export class InicioPage {
  protected readonly semaforo = inject(SemaforoServicio);
  protected readonly canton = inject(CantonServicio);
  protected readonly config = inject(ConfigMovilServicio);
  protected readonly simulado = inject(Simulado);
  private readonly router = inject(Router);
  private readonly hoja = inject(ActionSheetController);

  protected readonly notaColor = NOTA_COLOR;
  protected readonly textoCanton = textoCanton;
  protected readonly nota = signal(false);
  protected readonly resumen = signal<ResumenCanton | null>(null);
  protected readonly cargaCanton = signal(false);
  protected readonly errorCanton = signal(false);
  protected readonly datos = this.semaforo.datos;
  /** El último dato publicado puede ser de hace semanas: se dice cuál es, no «esta semana». */
  private readonly alDia = computed(() => {
    const s = this.datos();
    return !!s && semanaDe(new Date()) === `${s.anio}-${String(s.semana).padStart(2, '0')}`;
  });
  protected readonly contexto = computed(() => {
    const s = this.datos();
    if (!s) return '';
    return `${this.alDia() ? '' : 'Último dato: '}El Oro, semana ${s.semana}, ${diasDeSemana(s.anio, s.semana)}`;
  });
  protected readonly razones = computed(() => (this.datos() ? textosRazones(this.datos()!).map((r) => ({ ...r, texto: this.alDia() ? r.texto : r.texto.replace('en la provincia esta semana', 'en la provincia esa semana') })) : []));
  protected readonly incertidumbre = computed(() => (this.datos() ? textoIncertidumbre(this.datos()!) : ''));
  protected readonly lejania = computed(() => (this.datos() ? textoLejania(this.datos()!) : ''));
  /** Con las semanas a la vista: el cálculo llega hasta la 52 y alguna ya puede haber pasado. */
  protected readonly tituloRango = computed(() => {
    const dias = this.datos()?.diasPrevistos;
    return dias ? `Estimación del ${dias}` : 'Estimación para las próximas semanas';
  });
  protected readonly vencida = computed(() => {
    const s = this.datos();
    return s && estimacionVencida(s) ? s.semanasPrevistas.at(-1) : null;
  });
  protected readonly rango = computed(() => {
    const s = this.datos();
    const rango = s && textoRango(s);
    if (!s?.rango || !rango) return null;
    const esperado = textoEsperado(s);
    const escala = escalaDelRango(s.rango.superior);
    return {
      frase: esperado ?? rango,
      margen: esperado && s.rango.inferior !== s.rango.superior ? `Pueden ser desde ${s.rango.inferior} hasta ${s.rango.superior}: el margen es amplio.` : '',
      marca: esperado ? (s.esperado! / escala) * 100 : null,
      escala,
      inferior: s.rango.inferior,
      superior: s.rango.superior,
      desde: (s.rango.inferior / escala) * 100,
      ancho: Math.max(2, ((s.rango.superior - s.rango.inferior) / escala) * 100),
    };
  });

  constructor() {
    addIcons({ analyticsOutline, arrowDownOutline, arrowUpOutline, bulbOutline, cameraOutline, chevronDown, chevronUp, leafOutline, listOutline, rainyOutline, removeOutline, trendingDownOutline, trendingUpOutline });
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
