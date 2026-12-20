import { Component, computed, input } from '@angular/core';
import { Columna, columnas } from './linea';
import { DatosLinea, estadoEnso } from './tipos';

const ANCHO = 1000;
const IZQUIERDA = 48;
const CASOS = { arriba: 28, alto: 220 };
const LLUVIA = { arriba: 290, alto: 60 };
const ENSO = { arriba: 384, alto: 28 };
const ALTO = 448;

/** Línea de tiempo semanal: casos, pronóstico con intervalo, lluvia y El Niño en la misma escala. */
@Component({
  selector: 'app-linea-tiempo',
  template: `
    @let g = dibujo();
    <ul class="leyenda">
      <li><svg width="24" height="10" aria-hidden="true"><line class="confirmado" x1="0" x2="24" y1="5" y2="5" /><circle class="lleno" cx="12" cy="5" r="3.5" /></svg>Confirmado</li>
      <li><svg width="24" height="10" aria-hidden="true"><line class="preliminar" x1="0" x2="24" y1="5" y2="5" /><circle class="hueco" cx="12" cy="5" r="3.5" /></svg>Preliminar (publicado, sin confirmar)</li>
      <li><svg width="24" height="10" aria-hidden="true"><line class="modelo" x1="0" x2="24" y1="5" y2="5" /></svg>Modelo (estimación y pronóstico)</li>
      <li><svg width="24" height="10" aria-hidden="true"><rect class="banda" width="24" height="10" /></svg>Intervalo del 80 %</li>
    </ul>
    <div class="marco" tabindex="0" role="region" aria-label="Línea de tiempo">
      <svg [attr.viewBox]="'0 0 ' + ancho + ' ' + alto" aria-hidden="true" focusable="false">
        <text class="titulo" [attr.x]="izquierda" y="12">Casos por semana</text>
        @for (m of g.marcas; track m.valor) {
          <line class="rejilla" [attr.x1]="izquierda" [attr.x2]="ancho" [attr.y1]="m.y" [attr.y2]="m.y" />
          <text class="eje fin" [attr.x]="izquierda - 6" [attr.y]="m.y + 4">{{ m.valor }}</text>
        }
        <path class="banda" [attr.d]="g.banda" />
        <path class="preliminar" [attr.d]="g.preliminar" />
        <path class="confirmado" [attr.d]="g.confirmado" />
        <path class="modelo" [attr.d]="g.modelo" />
        @for (p of g.puntos; track p.clave) {
          <circle [attr.class]="p.clase" [attr.cx]="p.x" [attr.cy]="p.y" r="3.5"><title>{{ p.texto }}</title></circle>
        }
        @if (g.origen !== null) {
          <line class="corte" [attr.x1]="g.origen" [attr.x2]="g.origen" [attr.y1]="casos.arriba" [attr.y2]="alto - 24" />
          <text class="eje fin" [attr.x]="g.origen - 4" [attr.y]="casos.arriba + 10">última confirmada</text>
        }
        @if (g.futuro !== null) {
          <line class="corte hoy" [attr.x1]="g.futuro" [attr.x2]="g.futuro" [attr.y1]="casos.arriba" [attr.y2]="alto - 24" />
          <text class="eje inicio" [attr.x]="g.futuro + 4" [attr.y]="casos.arriba + 10">pronóstico</text>
        }

        <text class="titulo" [attr.x]="izquierda" [attr.y]="lluvia.arriba - 8">Lluvia semanal en la capital provincial (mm)</text>
        <text class="eje fin" [attr.x]="izquierda - 6" [attr.y]="lluvia.arriba + 10">{{ g.lluviaMaxima }}</text>
        @for (b of g.barras; track b.x) {
          <rect class="lluvia" [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.ancho" [attr.height]="b.alto"><title>{{ b.texto }}</title></rect>
        }
        <line class="rejilla" [attr.x1]="izquierda" [attr.x2]="ancho" [attr.y1]="lluvia.arriba + lluvia.alto" [attr.y2]="lluvia.arriba + lluvia.alto" />

        <text class="titulo" [attr.x]="izquierda" [attr.y]="enso.arriba - 8">El Niño (índice ONI de NOAA) · contexto, no mejoró el modelo en la evaluación</text>
        @for (c of g.oni; track c.x) {
          <rect [attr.class]="c.clase" [attr.x]="c.x" [attr.y]="enso.arriba" [attr.width]="c.ancho" [attr.height]="enso.alto" />
        }
        <!-- Los textos van después de todas las celdas para que ninguna los tape -->
        @for (c of g.oni; track c.x) {
          @if (c.etiqueta) {
            <text class="eje inicio" [attr.x]="c.x + 3" [attr.y]="enso.arriba + 18">{{ c.etiqueta }}</text>
          }
        }

        @for (e of g.ejeX; track e.x) {
          <text class="eje" [attr.x]="e.x" [attr.y]="alto - 8">{{ e.texto }}</text>
        }
      </svg>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .leyenda { display: flex; flex-wrap: wrap; gap: var(--espacio-2) var(--espacio-5); margin: 0 0 var(--espacio-3); padding: 0; list-style: none; color: var(--suave); }
    .leyenda li { display: flex; align-items: center; gap: var(--espacio-2); }
    .marco { overflow-x: auto; }
    .marco > svg { display: block; width: 100%; min-width: 720px; height: auto; }
    text { fill: var(--suave); font-size: var(--letra-etiqueta); text-anchor: middle; }
    .titulo { fill: var(--texto); font-weight: 600; text-anchor: start; }
    .fin { text-anchor: end; }
    .inicio { text-anchor: start; }
    path, line { fill: none; }
    .rejilla { stroke: var(--borde); }
    .banda { fill: var(--acento-fondo); stroke: none; }
    .confirmado { stroke: var(--texto); stroke-width: 2; }
    .preliminar { stroke: var(--aviso-texto); stroke-width: 2; stroke-dasharray: 2 4; }
    .modelo { stroke: var(--acento); stroke-width: 2; stroke-dasharray: 7 4; }
    .lleno { fill: var(--texto); }
    .hueco { fill: var(--superficie); stroke: var(--aviso-texto); stroke-width: 2; }
    .previsto { fill: var(--acento); }
    .corte { stroke: var(--borde-control); stroke-dasharray: 3 3; }
    .hoy { stroke: var(--acento); }
    .lluvia { fill: var(--coro-2); }
    .nino { fill: var(--aviso-fondo); stroke: var(--borde-control); stroke-width: 0.5; }
    .neutro { fill: var(--superficie); stroke: var(--borde); stroke-width: 0.5; }
  `,
})
export class LineaTiempo {
  readonly datos = input.required<DatosLinea>();
  protected readonly ancho = ANCHO;
  protected readonly alto = ALTO;
  protected readonly izquierda = IZQUIERDA;
  protected readonly casos = CASOS;
  protected readonly lluvia = LLUVIA;
  protected readonly enso = ENSO;

  protected readonly dibujo = computed(() => {
    const d = this.datos();
    const cols = columnas(d);
    const paso = (ANCHO - IZQUIERDA) / Math.max(1, cols.length);
    const x = (i: number) => IZQUIERDA + (i + 0.5) * paso;
    const maximo = Math.max(1, ...cols.map((c) => Math.max(c.observado?.casos ?? 0, c.previsto?.superior ?? 0)));
    const y = (v: number) => CASOS.arriba + (1 - v / maximo) * CASOS.alto;
    const xy = (i: number, v: number) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    const linea = (puntos: string[]) => (puntos.length ? `M${puntos.join('L')}` : '');
    const serie = (valor: (c: Columna) => number | undefined) =>
      cols.flatMap((c, i) => (valor(c) === undefined ? [] : [xy(i, valor(c)!)]));

    const origen = cols.findIndex((c) => c.fecha === d.ultimaSemanaConfirmada?.fechaInicio);
    const desdeOrigen = origen >= 0 ? [xy(origen, cols[origen].observado?.casos ?? 0)] : [];
    const previstas = cols.flatMap((c, i) => (c.previsto ? [{ i, p: c.previsto }] : []));
    const banda = previstas.length
      ? `${linea([...desdeOrigen, ...previstas.map(({ i, p }) => xy(i, p.superior))])}L${[...previstas].reverse().map(({ i, p }) => xy(i, p.inferior)).join('L')}${desdeOrigen.length ? `L${desdeOrigen[0]}` : ''}Z`
      : '';
    const confirmadas = serie((c) => (c.observado && !c.observado.preliminar ? c.observado.casos : undefined));
    const preliminares = serie((c) => (c.observado?.preliminar ? c.observado.casos : undefined));

    const puntos = cols.flatMap((c, i) => {
      const salida: { clave: string; clase: string; x: number; y: number; texto: string }[] = [];
      const o = c.observado;
      if (o) salida.push({ clave: `o${c.fecha}`, clase: o.preliminar ? 'hueco' : 'lleno', x: x(i), y: y(o.casos), texto: `S${c.semana}: ${o.casos} casos${o.preliminar ? ' (preliminar)' : ''}` });
      const p = c.previsto;
      if (p) salida.push({ clave: `p${c.fecha}`, clase: 'previsto', x: x(i), y: y(p.casos), texto: `S${c.semana}: ${Math.round(p.casos)} casos, entre ${Math.round(p.inferior)} y ${Math.round(p.superior)}` });
      return salida;
    });

    const lluviaMaxima = Math.ceil(Math.max(1, ...cols.map((c) => c.lluvia ?? 0)));
    const barras = cols.flatMap((c, i) => {
      if (c.lluvia === undefined) return [];
      const alto = (c.lluvia / lluviaMaxima) * LLUVIA.alto;
      return [{ x: x(i) - paso * 0.35, ancho: paso * 0.7, y: LLUVIA.arriba + LLUVIA.alto - alto, alto, texto: `S${c.semana}: ${c.lluvia.toFixed(1)} mm` }];
    });

    const oni = cols.map((c, i) => {
      const cambia = c.oni !== cols[i - 1]?.oni;
      return {
        x: IZQUIERDA + i * paso,
        ancho: paso,
        clase: c.oni !== undefined && c.oni >= 0.5 ? 'nino' : 'neutro',
        etiqueta: !cambia ? '' : c.oni === undefined ? 'sin dato' : `${c.oni > 0 ? '+' : ''}${c.oni.toFixed(1)} ${estadoEnso(c.oni)}`,
      };
    });

    const primeraFutura = cols.findIndex((c) => c.futura);
    return {
      marcas: [0, 0.5, 1].map((f) => ({ valor: Math.round(maximo * f), y: y(maximo * f) })),
      banda,
      confirmado: linea(confirmadas),
      // La línea punteada arranca en el último confirmado
      preliminar: linea(preliminares.length ? [...confirmadas.slice(-1), ...preliminares] : []),
      modelo: linea([...desdeOrigen, ...previstas.map(({ i, p }) => xy(i, p.casos))]),
      puntos,
      origen: origen >= 0 ? x(origen) : null,
      futuro: primeraFutura >= 0 ? IZQUIERDA + primeraFutura * paso : null,
      lluviaMaxima,
      barras,
      oni,
      ejeX: cols.flatMap((c, i) => ((cols.length - 1 - i) % 4 === 0 ? [{ x: x(i), texto: `S${c.semana}` }] : [])),
    };
  });
}
