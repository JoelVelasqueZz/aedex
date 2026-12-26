import { Component, computed, input } from '@angular/core';
import { Vigencia, entero } from './respuesta';
import { ChipRiesgo } from './chip-riesgo';
import { NOMBRE_NIVEL } from './tipos';

/** Lo que recibe la app ciudadana, tal como viene en la respuesta del pronóstico. */
export interface NivelCiudadano {
  nivel: string;
  semana?: number;
  casos?: number;
  referencia?: { p25: number; p75: number; p90: number };
}

const HABITUAL: Record<string, string> = {
  VERDE: 'Normal: los casos de dengue son los de siempre',
  AMARILLO: 'Algo alto: hay más casos de dengue de lo normal',
  NARANJA: 'Alto: hay bastantes más casos de dengue de lo normal',
  ROJO: 'Muy alto: hay muchos más casos de dengue de lo normal',
};
const uno = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });

/** Por qué la app ciudadana y este panel pueden decir cosas distintas sin contradecirse. */
@Component({
  selector: 'app-dos-medidas',
  imports: [ChipRiesgo],
  template: `
    <p class="entrada">La app ciudadana y este panel responden preguntas distintas. Las dos respuestas valen.</p>
    <div class="dos">
      @if (ciudadano(); as c) {
        <section>
          <h3>Nivel de la app: ¿hay más casos que otros años?</h3>
          <p class="respuesta">{{ c.texto }}</p>
          <div class="regla" role="img" [attr.aria-label]="c.lectura">
            <span class="pista"><i class="normal" [style.left.%]="c.desde" [style.width.%]="c.ancho"></i></span>
            <small [style.left.%]="c.desde">Lo normal</small>
            <b [style.left.%]="c.marca" [class.derecha]="c.marca > 50">{{ c.casos }} casos</b>
          </div>
          <p class="suave">Es lo que ve la gente en la app. Compara los casos de la semana {{ c.semana }} con los de la misma época de otros años en {{ lugar() }}, cuando lo normal era de {{ c.minimo }} a {{ c.maximo }}.</p>
        </section>
      }
      <section>
        <h3>{{ vigencia().vencido ? 'Riesgo previsto: ¿se esperaba más que en otras provincias?' : 'Riesgo previsto: ¿se espera más que en otras provincias?' }}</h3>
        <p class="respuesta"><app-chip-riesgo [nivel]="vigencia().foco.nivelRiesgo" /></p>
        @if (panel(); as p) {
          <div class="regla niveles" role="img" [attr.aria-label]="p.lectura">
            <span class="pista">@for (n of p.tramos; track n.nombre) {<i [class.lleno]="n.lleno">{{ n.nombre }}</i>}</span>
            <b [style.left.%]="p.marca" [class.derecha]="p.marca > 50">{{ p.tasa }}</b>
          </div>
        }
        <p class="suave">{{ vigencia().vencido ? 'Era el último riesgo previsto: ya no vale para hoy.' : 'Es el de este panel.' }} Mira los casos estimados para la semana {{ vigencia().foco.semana }} por cada 100 000 habitantes y los compara con todas las provincias. {{ panel()?.nota }} {{ otras() }}</p>
      </section>
    </div>
  `,
  styles: `
    :host { display: block; }
    h3, p { margin: 0; }
    .entrada { margin: 0 0 var(--espacio-5); color: var(--suave); }
    .dos { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: var(--espacio-5) var(--espacio-7); }
    section { display: grid; grid-template-rows: auto auto auto 1fr; gap: var(--espacio-2); min-width: 0; }
    h3 { color: var(--suave); font-family: var(--fuente-texto); font-size: var(--letra-cuerpo); letter-spacing: 0; }
    .respuesta { min-height: var(--espacio-6); color: var(--titulo); font-family: var(--fuente-titulo); font-size: var(--letra-seccion); font-weight: 600; line-height: 1.3; }
    .suave { max-width: 62ch; }
    .regla { position: relative; padding: var(--espacio-6) 0 var(--espacio-2); }
    .pista { position: relative; display: flex; gap: var(--espacio-1); height: 14px; border-radius: var(--radio-s); background: var(--est-carril); }
    .normal { position: absolute; top: 0; bottom: 0; border-radius: var(--radio-s); background: var(--serie-tenue); }
    small { position: absolute; top: var(--espacio-1); color: var(--suave); font-size: var(--letra-detalle); }
    .regla b { position: absolute; top: 0; bottom: 0; padding-left: var(--espacio-2); border-left: 2px solid var(--titulo); color: var(--titulo); font-size: var(--letra-detalle); line-height: 1.6; white-space: nowrap; }
    .regla b.derecha { padding: 0 var(--espacio-2) 0 0; border: 0; border-right: 2px solid var(--titulo); translate: -100% 0; }
    .niveles .pista { height: auto; background: none; }
    .niveles i { flex: 1; border-radius: var(--radio-s); background: var(--est-carril); color: var(--suave); font-size: var(--letra-detalle); font-style: normal; line-height: 1.85; text-align: center; }
    .niveles i.lleno { background: var(--acento-fondo); color: var(--texto); font-weight: 600; }
  `,
})
export class DosMedidas {
  readonly lugar = input.required<string>();
  readonly vigencia = input.required<Vigencia>();
  readonly cortes = input.required<number[]>();
  readonly semaforo = input<NivelCiudadano | null | undefined>(null);

  protected readonly ciudadano = computed(() => {
    const s = this.semaforo();
    if (!s?.referencia || s.casos === undefined || !HABITUAL[s.nivel]) return null;
    const { p25, p75 } = s.referencia;
    const tope = Math.max(s.casos, p75) * 1.15 || 1;
    return {
      texto: HABITUAL[s.nivel],
      semana: s.semana,
      casos: entero(s.casos),
      minimo: entero(p25),
      maximo: entero(p75),
      desde: (p25 / tope) * 100,
      ancho: Math.max(1, ((p75 - p25) / tope) * 100),
      marca: (s.casos / tope) * 100,
      lectura: `${entero(s.casos)} casos. Lo normal era de ${entero(p25)} a ${entero(p75)}.`,
    };
  });

  /** La marca cae dentro del tramo de su nivel, en proporción: los cortes no están a la misma distancia. */
  protected readonly panel = computed(() => {
    const cortes = this.cortes();
    if (cortes.length !== 3) return null;
    const tasa = this.vigencia().foco.tasaPor100000;
    const limites = [0, ...cortes, Math.max(cortes[2] * 2, tasa * 1.1)];
    const i = cortes.filter((c) => tasa >= c).length;
    const nivel = this.vigencia().foco.nivelRiesgo;
    const suyo = (['BAJO', 'MEDIO', 'ALTO', 'MUY_ALTO'] as const).indexOf(nivel as 'BAJO');
    return {
      nota: suyo >= 0 && suyo < i ? 'Queda en este nivel porque no supera lo habitual para esas semanas.' : '',
      tasa: `${uno.format(tasa)} por cada 100 000`,
      marca: ((i + (tasa - limites[i]) / (limites[i + 1] - limites[i])) / 4) * 100,
      tramos: (['BAJO', 'MEDIO', 'ALTO', 'MUY_ALTO'] as const).map((n) => ({ nombre: NOMBRE_NIVEL[n], lleno: n === nivel })),
      lectura: `${uno.format(tasa)} casos estimados por cada 100 000 habitantes. Riesgo ${NOMBRE_NIVEL[nivel].toLowerCase()}.`,
    };
  });

  /** Si otras semanas del mismo pronóstico salieron con otro nivel, se dice: el resumen de provincias usa la primera. */
  protected readonly otras = computed(() => {
    const { semanas, foco } = this.vigencia();
    const distintas = semanas.filter((s) => s.momento !== 'pasada' && s.nivelRiesgo !== foco.nivelRiesgo);
    if (!distintas.length) return '';
    return distintas.map((s) => `La semana ${s.semana} salió con riesgo ${NOMBRE_NIVEL[s.nivelRiesgo].toLowerCase()}.`).join(' ');
  });
}
