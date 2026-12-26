import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { CANTONES } from '../../core/cantones';
import { ContadorAlertas } from '../../core/alertas';
import { descargar } from '../../core/csv';
import { ModoGraficos, Preferencias, SEVERIDADES, SeveridadAlerta, Ajustes as Valores, leer } from '../../core/preferencias';
import { Sesion } from '../../core/sesion';
import { APARIENCIAS, Apariencia, Tema } from '../../core/tema';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { Icono } from '../../ui/icono';
import { CAPAS, Capa } from '../mapa/tipos';
import { CuentaSegundoFactor } from '../segundo-factor/cuenta';
import { ROLES_PERSONAL } from '../usuarios/roles';

/** La comprueba test/tema-inicial.test.mjs contra package.json. */
const VERSION = '0.1.0';

const LICENCIAS = [
  'Angular y componentes: MIT',
  'RxJS: Apache 2.0',
  'Leaflet: BSD de 2 cláusulas',
  'Geologica e Instrument Sans: SIL Open Font License 1.1',
  'three.js: MIT',
  'Relieve: Copernicus DEM GLO-90, © DLR y Airbus, proporcionado por la Unión Europea y la ESA',
  'Límites cantonales: Ministerio de Gobierno (CONALI), Organización Territorial Parroquial, 03/02/2026, CC BY 4.0',
  'Datos del mapa: © OpenStreetMap (ODbL), © OpenMapTiles, teselas de Stadia Maps',
];

const APARIENCIA: Record<Apariencia, string> = { sistema: 'Sistema', claro: 'Claro', oscuro: 'Oscuro' };
const GRAFICO: Record<ModoGraficos, string> = {
  auto: 'Se adapta al equipo: baja el detalle al moverse solo si hace falta.',
  alta: 'No baja la calidad al moverse. Puede ir muy lento en equipos sin aceleración gráfica.',
  ligero: 'Sin 3D: la entrada muestra una imagen fija del relieve y el Mapa abre en plano, con los mismos datos.',
};
const SEVERIDAD: Record<SeveridadAlerta, string> = { CRITICA: 'Crítica', ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' };

/** Hasta dos iniciales de la parte local del correo. */
export function iniciales(correo: string): string {
  const partes = correo.split('@')[0].split(/[._\-+]+/).filter(Boolean);
  return partes.slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
}

interface Grupo {
  id: string;
  titulo: string;
  elegido: string;
  opciones: [valor: string, nombre: string][];
  /** Qué hace la opción elegida. */
  ayuda?: string;
  elegir: (valor: string) => void;
}

@Component({
  selector: 'app-ajustes',
  imports: [CuentaSegundoFactor, EncabezadoPagina, Icono, NgTemplateOutlet],
  template: `
    <ng-template #segmentos let-g>
      <div class="linea" role="radiogroup" [attr.aria-labelledby]="'t-' + g.id">
        <div class="que">
          <span class="nombre" [id]="'t-' + g.id">{{ g.titulo }}</span>
          @if (g.ayuda) {
            <p class="ayuda" aria-live="polite">{{ g.ayuda }}</p>
          }
        </div>
        <div class="segmentos">
          @for (o of g.opciones; track o[0]) {
            <label [for]="g.id + '-' + o[0]"><input type="radio" [name]="g.id" [id]="g.id + '-' + o[0]" [checked]="g.elegido === o[0]" (change)="g.elegir(o[0])" />{{ o[1] }}</label>
          }
        </div>
      </div>
    </ng-template>

    <div class="contenido">
      <app-encabezado-pagina titulo="Ajustes" sobretitulo="Se aplican al momento y se guardan en este navegador" />

      <section aria-labelledby="s-apariencia">
        <header><h2 id="s-apariencia">Apariencia</h2></header>
        <div class="grupo">
          @for (g of apariencia(); track g.id) {
            <ng-container [ngTemplateOutlet]="segmentos" [ngTemplateOutletContext]="{ $implicit: g }" />
          }
          <label class="linea" for="sinAnimaciones">
            <span class="que"><span class="nombre">Reducir animaciones</span></span>
            <input class="interruptor" type="checkbox" role="switch" id="sinAnimaciones" [checked]="valor().sinAnimaciones" (change)="cambiar({ sinAnimaciones: !valor().sinAnimaciones })" />
          </label>
        </div>
      </section>

      <section aria-labelledby="s-mapa">
        <header><h2 id="s-mapa">Mapa</h2><p>Cómo se abre y en qué unidades mide.</p></header>
        <div class="grupo">
          <div class="linea">
            <label class="que nombre" for="canton">Cantón al abrir</label>
            <select #canton id="canton" (change)="cambiar({ canton: canton.value })">
              @for (c of cantones; track c.id) {
                <option [value]="c.id" [selected]="c.id === valor().canton">{{ c.nombre }}{{ c.conDatos ? '' : ' (sin datos)' }}</option>
              }
            </select>
          </div>
          <div class="linea" role="group" aria-labelledby="t-capas">
            <span class="que nombre" id="t-capas">Capas al abrir</span>
            <div class="varias">
              @for (c of capas; track c.id) {
                <label [for]="'capa-' + c.id"><input type="checkbox" [id]="'capa-' + c.id" [checked]="valor().capas[c.id]" (change)="alternarCapa(c.id)" /><app-icono nombre="elegido" />{{ c.nombre }}</label>
              }
            </div>
          </div>
          @for (g of mapa(); track g.id) {
            <ng-container [ngTemplateOutlet]="segmentos" [ngTemplateOutletContext]="{ $implicit: g }" />
          }
        </div>
      </section>

      <section aria-labelledby="s-alertas">
        <header><h2 id="s-alertas">Alertas</h2><p>Qué te avisa y cómo.</p></header>
        <div class="grupo">
          <div class="linea" role="group" aria-labelledby="t-severidades">
            <div class="que">
              <span class="nombre" id="t-severidades">Severidades visibles</span>
              <p class="ayuda">Afectan a los avisos nuevos y al contador del menú, que suma las críticas y altas de los últimos 7 días que dejes visibles.</p>
            </div>
            <div class="varias">
              @for (s of severidades; track s.id) {
                <label [for]="'severidad-' + s.id"><input type="checkbox" [id]="'severidad-' + s.id" [checked]="valor().severidades.includes(s.id)" (change)="alternarSeveridad(s.id)" /><app-icono nombre="elegido" />{{ s.nombre }}</label>
              }
            </div>
          </div>
          <label class="linea" for="sonido">
            <span class="que">
              <span class="nombre">Sonido al llegar alertas nuevas</span>
              <span class="ayuda">El navegador solo lo permite después de que hayas tocado la página.</span>
            </span>
            <input class="interruptor" type="checkbox" role="switch" id="sonido" [checked]="valor().sonido" (change)="cambiar({ sonido: !valor().sonido })" />
          </label>
        </div>
      </section>

      <section id="cuenta" aria-labelledby="s-cuenta">
        <header><h2 id="s-cuenta">Perfil</h2><p>La cuenta con la que entraste.</p></header>
        <div class="grupo">
          <div class="linea perfil">
            <span class="avatar" aria-hidden="true">{{ iniciales() }}</span>
            <div class="que">
              <span class="nombre">{{ usuario()?.email }}</span>
              <p class="ayuda">{{ rol() }}. La contraseña se cambia en la app móvil, en Más.</p>
            </div>
          </div>
        </div>
      </section>

      <!-- Sigue a «Perfil», que es solo de lectura, sin ser parte de ella ni otra sección -->
      <div class="continuacion">
        <div class="grupo"><app-cuenta-segundo-factor /></div>
      </div>

      <section aria-labelledby="s-preferencias">
        <header><h2 id="s-preferencias">Mis preferencias</h2><p>Llévalas a otro navegador.</p></header>
        <div class="grupo">
          <div class="linea">
            <div class="que">
              <span class="nombre">Archivo de preferencias</span>
              <p class="ayuda">No incluye tu sesión, tu correo ni ningún dato del sistema.</p>
            </div>
            <div class="botones">
              <button type="button" id="exportar" (click)="exportar()">Exportar</button>
              <label class="boton" for="importar">Importar<input #archivo type="file" id="importar" accept="application/json,.json" (change)="importar(archivo)" /></label>
            </div>
          </div>
          @if (importado()) {
            <p class="aviso ok" role="status">Preferencias importadas. Ya están aplicadas.</p>
          }
          @if (errorImportar()) {
            <p class="aviso error" role="alert">Ese archivo no es un archivo de preferencias de AEDEX. No se cambió nada.</p>
          }
        </div>
      </section>

      <section aria-labelledby="s-privacidad">
        <header><h2 id="s-privacidad">Privacidad y acerca de</h2><p>AEDEX, panel web, versión {{ version }}.</p></header>
        <div class="grupo">
          <p class="texto">El fondo del mapa lo sirve Stadia Maps (y OpenStreetMap si falla): al verlo, tu navegador les envía tu dirección IP y la zona que estás mirando. No se envían datos de inspecciones ni de tu cuenta.</p>
          <details>
            <summary><span class="nombre">Licencias y fuentes</span><app-icono nombre="abajo" /></summary>
            <ul>
              @for (l of licencias; track l) {
                <li>{{ l }}</li>
              }
            </ul>
          </details>
        </div>
      </section>
    </div>
  `,
  styles: `
    .contenido { display: flex; flex-direction: column; gap: var(--espacio-6); max-width: 1200px; margin: 0 auto; }
    section { display: grid; grid-template-columns: 232px minmax(0, 1fr); gap: var(--espacio-3) var(--espacio-6); scroll-margin-top: calc(var(--barra-alto) + var(--espacio-4)); }
    header { align-self: start; position: sticky; top: calc(var(--barra-alto) + var(--espacio-5)); padding-top: var(--espacio-3); }
    .continuacion { display: grid; grid-template-columns: 232px minmax(0, 1fr); column-gap: var(--espacio-6); margin-top: calc(-1 * var(--espacio-4)); }
    .continuacion .grupo { grid-column: 2; }
    h2, p, ul { margin: 0; }
    header p { margin-top: var(--espacio-1); color: var(--suave); }

    .grupo { padding: 0 var(--espacio-5); border-radius: var(--radio-l); background: var(--superficie); box-shadow: var(--sombra); }
    .linea { display: flex; align-items: center; justify-content: space-between; gap: var(--espacio-3) var(--espacio-5); min-height: 68px; padding: var(--espacio-3) 0; }
    .linea ~ .linea, details { border-top: 1px solid var(--borde); }
    label.linea { cursor: pointer; }
    .que { flex: 1 1 200px; min-width: 0; }
    .nombre { color: var(--titulo); font-weight: 600; overflow-wrap: anywhere; }
    .ayuda { display: block; max-width: 52ch; margin-top: var(--espacio-1); color: var(--suave); font-size: var(--letra-detalle); font-weight: 400; }
    .linea select { width: 232px; max-width: 100%; }

    /* Una sola opción: segmentos. El campo cubre su etiqueta, así todo el segmento responde */
    .segmentos { display: flex; flex: none; padding: var(--espacio-1); border-radius: var(--radio-s); background: var(--hundido); }
    .segmentos label, .varias label { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: var(--espacio-1); min-height: calc(var(--control) - var(--espacio-2)); padding: 0 var(--espacio-3); border-radius: var(--radio-s); color: var(--suave); cursor: pointer; white-space: nowrap; transition: background-color var(--transicion), color var(--transicion), box-shadow var(--transicion); }
    .segmentos input, .varias input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; opacity: 0; cursor: pointer; }
    .segmentos label:has(:checked) { background: var(--superficie); box-shadow: var(--sombra); color: var(--acento-texto); }

    /* Varias a la vez: cada una con su marca */
    .varias { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--espacio-2); }
    .varias label { border: 1px solid var(--borde-control); }
    .varias app-icono { width: 0; opacity: 0; transition: width var(--transicion), opacity var(--transicion); }
    .varias label:has(:checked) { border-color: var(--acento-texto); background: var(--acento-fondo); color: var(--acento-texto); }
    .varias label:has(:checked) app-icono { width: 18px; opacity: 1; }
    label:has(:focus-visible) { outline: 3px solid var(--acento-texto); outline-offset: 2px; }

    .interruptor { appearance: none; position: relative; flex: none; width: 48px; height: 28px; margin: 0; padding: 0; border: 2px solid var(--borde-control); border-radius: var(--radio-l); background: var(--hundido); cursor: pointer; }
    .interruptor::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: var(--borde-control); transition: translate var(--transicion), background-color var(--transicion); }
    .interruptor:checked { border-color: var(--acento); background: var(--acento); }
    .interruptor:checked::after { translate: 20px 0; background: var(--sobre-acento); }
    .interruptor:focus-visible { outline: none; }

    .perfil { justify-content: flex-start; }
    .avatar { display: grid; place-items: center; flex: none; width: 44px; height: 44px; border-radius: 50%; background: var(--acento-fondo); color: var(--acento-texto); font-weight: 700; }
    .botones { display: flex; flex-wrap: wrap; gap: var(--espacio-2); }
    .boton { position: relative; display: inline-flex; align-items: center; min-height: var(--control); padding: 0 var(--espacio-3); border: 1px solid var(--borde-control); border-radius: var(--radio-s); cursor: pointer; }
    .boton input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
    .texto { padding: var(--espacio-4) 0; max-width: 72ch; }
    .aviso { margin: 0 0 var(--espacio-4); }
    summary { display: flex; align-items: center; justify-content: space-between; min-height: 56px; cursor: pointer; list-style: none; }
    summary::-webkit-details-marker { display: none; }
    summary app-icono { transition: rotate var(--transicion); }
    details[open] summary app-icono { rotate: 180deg; }
    ul { padding: 0 0 var(--espacio-4) var(--espacio-5); color: var(--suave); }

    @media (hover: hover) {
      .segmentos label:hover, .varias label:hover, .boton:hover { color: var(--acento-texto); }
      .boton:hover { border-color: var(--acento-texto); }
    }
    @media (max-width: 62.5em) {
      section, .continuacion { grid-template-columns: minmax(0, 1fr); }
      .continuacion .grupo { grid-column: 1; }
      header { position: static; padding: 0; }
    }
    @media (max-width: 40em) {
      .grupo { padding: 0 var(--espacio-4); }
      .linea:not(label):not(.perfil) { flex-direction: column; align-items: stretch; }
      .que { flex-basis: auto; }
      .segmentos label { flex: 1; padding: 0 var(--espacio-1); }
      .varias { justify-content: flex-start; }
      .linea select { width: 100%; }
    }
  `,
})
export class Ajustes {
  private readonly preferencias = inject(Preferencias);
  private readonly tema = inject(Tema);
  private readonly alertas = inject(ContadorAlertas);
  protected readonly usuario = inject(Sesion).usuario;
  protected readonly valor = this.preferencias.valor;

  protected readonly version = VERSION;
  protected readonly licencias = LICENCIAS;
  protected readonly cantones = CANTONES;
  protected readonly capas = CAPAS;
  protected readonly severidades = SEVERIDADES.map((id) => ({ id, nombre: SEVERIDAD[id] }));
  protected readonly rol = computed(() => ROLES_PERSONAL.find((r) => r.valor === this.usuario()?.rol)?.nombre ?? this.usuario()?.rol);

  protected readonly iniciales = computed(() => iniciales(this.usuario()?.email ?? ''));
  protected readonly importado = signal(false);
  protected readonly errorImportar = signal(false);

  protected exportar(): void {
    const datos = { version: VERSION, apariencia: this.tema.apariencia(), preferencias: this.valor() };
    descargar('aedex-preferencias.json', JSON.stringify(datos, null, 2), 'application/json');
  }

  protected async importar(entrada: HTMLInputElement): Promise<void> {
    const archivo = entrada.files?.[0];
    if (!archivo) return;
    this.importado.set(false);
    this.errorImportar.set(false);
    try {
      const datos = JSON.parse(await archivo.text());
      if (!datos?.preferencias || typeof datos.preferencias !== 'object') throw new Error('sin preferencias');
      // leer() deja pasar solo claves y valores conocidos
      // El aviso de que el 3D va lento es de cada equipo, no viaja en el archivo
      const { avisoGraficos } = this.valor();
      this.preferencias.cambiar({ ...leer(JSON.stringify(datos.preferencias)), avisoGraficos });
      const apariencia = APARIENCIAS.find((a) => a === datos.apariencia);
      if (apariencia) this.tema.elegir(apariencia);
      this.importado.set(true);
      void this.alertas.actualizar();
    } catch {
      this.errorImportar.set(true);
    }
    // Permite volver a elegir el mismo archivo
    entrada.value = '';
  }

  protected readonly apariencia = computed<Grupo[]>(() => [
    {
      id: 'tema',
      titulo: 'Tema',
      elegido: this.tema.apariencia(),
      opciones: APARIENCIAS.map((a) => [a, APARIENCIA[a]]),
      elegir: (v) => this.tema.elegir(v as Apariencia),
    },
    this.grupo('texto', 'Tamaño de letra', [['normal', 'Normal'], ['grande', 'Grande']]),
    this.grupo('densidad', 'Densidad', [['comoda', 'Cómoda'], ['compacta', 'Compacta']]),
    { ...this.grupo('graficos', 'Gráficos 3D', [['auto', 'Automático'], ['alta', 'Alta calidad'], ['ligero', 'Ligero']]), ayuda: GRAFICO[this.valor().graficos] },
  ]);

  protected readonly mapa = computed<Grupo[]>(() => [
    this.grupo('mapaBase', 'Estilo del mapa', [['tema', 'Según el tema'], ['claro', 'Claro'], ['oscuro', 'Oscuro']]),
    this.grupo('distancia', 'Distancias', [['m', 'Metros'], ['km', 'Kilómetros']]),
    this.grupo('area', 'Áreas', [['km2', 'km²'], ['ha', 'Hectáreas']]),
  ]);

  private grupo(id: 'graficos' | 'texto' | 'densidad' | 'mapaBase' | 'distancia' | 'area', titulo: string, opciones: Grupo['opciones']): Grupo {
    return { id, titulo, opciones, elegido: this.valor()[id], elegir: (v) => this.cambiar({ [id]: v }) };
  }

  protected cambiar(cambio: Partial<Valores>): void {
    this.preferencias.cambiar(cambio);
  }

  protected alternarCapa(capa: Capa): void {
    this.cambiar({ capas: { ...this.valor().capas, [capa]: !this.valor().capas[capa] } });
  }

  protected alternarSeveridad(s: SeveridadAlerta): void {
    const actuales = this.valor().severidades;
    this.cambiar({ severidades: SEVERIDADES.filter((x) => (x === s ? !actuales.includes(x) : actuales.includes(x))) });
    void this.alertas.actualizar();
  }
}
