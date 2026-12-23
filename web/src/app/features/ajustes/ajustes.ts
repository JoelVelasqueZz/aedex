import { Component, computed, inject, signal } from '@angular/core';
import { CANTONES } from '../../core/cantones';
import { ContadorAlertas } from '../../core/alertas';
import { descargar } from '../../core/csv';
import { ModoGraficos, Preferencias, SEVERIDADES, SeveridadAlerta, Ajustes as Valores, leer } from '../../core/preferencias';
import { Sesion } from '../../core/sesion';
import { APARIENCIAS, Apariencia, Tema } from '../../core/tema';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { CAPAS, Capa } from '../mapa/tipos';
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
  'Límites cantonales: geoBoundaries e INEC (2019), CC BY 3.0 IGO',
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
  imports: [EncabezadoPagina],
  template: `
    <div class="contenido">
      <app-encabezado-pagina titulo="Ajustes" sobretitulo="Se guardan en este navegador" />
      <div class="rejilla">
        <section class="panel" aria-labelledby="s-apariencia">
          <h2 id="s-apariencia">Apariencia</h2>
          @for (g of apariencia(); track g.id) {
            <fieldset>
              <legend class="sobretitulo">{{ g.titulo }}</legend>
              <div class="fila">
                @for (o of g.opciones; track o[0]) {
                  <label [for]="g.id + '-' + o[0]"><input type="radio" [name]="g.id" [id]="g.id + '-' + o[0]" [checked]="g.elegido === o[0]" (change)="g.elegir(o[0])" />{{ o[1] }}</label>
                }
              </div>
              @if (g.ayuda) {
                <p class="suave ayuda" aria-live="polite">{{ g.ayuda }}</p>
              }
            </fieldset>
          }
          <label for="sinAnimaciones"><input type="checkbox" id="sinAnimaciones" [checked]="valor().sinAnimaciones" (change)="cambiar({ sinAnimaciones: !valor().sinAnimaciones })" />Reducir animaciones</label>
        </section>

        <section class="panel" aria-labelledby="s-mapa">
          <h2 id="s-mapa">Mapa</h2>
          @for (g of mapa(); track g.id) {
            <fieldset>
              <legend class="sobretitulo">{{ g.titulo }}</legend>
              <div class="fila">
                @for (o of g.opciones; track o[0]) {
                  <label [for]="g.id + '-' + o[0]"><input type="radio" [name]="g.id" [id]="g.id + '-' + o[0]" [checked]="g.elegido === o[0]" (change)="g.elegir(o[0])" />{{ o[1] }}</label>
                }
              </div>
            </fieldset>
          }
          <label for="canton" class="sobretitulo">Cantón al abrir</label>
          <select #canton id="canton" (change)="cambiar({ canton: canton.value })">
            @for (c of cantones; track c.id) {
              <option [value]="c.id" [selected]="c.id === valor().canton">{{ c.nombre }}{{ c.conDatos ? '' : ' (sin datos)' }}</option>
            }
          </select>
          <fieldset>
            <legend class="sobretitulo">Capas al abrir</legend>
            <div class="fila">
              @for (c of capas; track c.id) {
                <label [for]="'capa-' + c.id"><input type="checkbox" [id]="'capa-' + c.id" [checked]="valor().capas[c.id]" (change)="alternarCapa(c.id)" />{{ c.nombre }}</label>
              }
            </div>
          </fieldset>
        </section>

        <section class="panel" aria-labelledby="s-alertas">
          <h2 id="s-alertas">Alertas</h2>
          <label for="sonido"><input type="checkbox" id="sonido" [checked]="valor().sonido" (change)="cambiar({ sonido: !valor().sonido })" />Sonido al llegar alertas nuevas</label>
          <p class="suave ayuda">El navegador solo lo permite después de que hayas tocado la página.</p>
          <fieldset>
            <legend class="sobretitulo">Severidades visibles</legend>
            <div class="fila">
              @for (s of severidades; track s.id) {
                <label [for]="'severidad-' + s.id"><input type="checkbox" [id]="'severidad-' + s.id" [checked]="valor().severidades.includes(s.id)" (change)="alternarSeveridad(s.id)" />{{ s.nombre }}</label>
              }
            </div>
          </fieldset>
          <p class="suave ayuda">Afectan a los avisos de alertas nuevas y al contador de la barra, que suma las críticas y altas de los últimos 7 días que dejes visibles.</p>
        </section>

        <section class="panel" id="cuenta" aria-labelledby="s-cuenta">
          <h2 id="s-cuenta">Perfil</h2>
          <div class="perfil">
            <span class="avatar" aria-hidden="true">{{ iniciales() }}</span>
            <dl>
              <dt>Correo</dt>
              <dd>{{ usuario()?.email }}</dd>
              <dt>Rol</dt>
              <dd>{{ rol() }}</dd>
            </dl>
          </div>
          <p class="suave ayuda">Cambiar la contraseña y ver las sesiones activas llegará más adelante.</p>
        </section>

        <section class="panel ancho" aria-labelledby="s-preferencias">
          <h2 id="s-preferencias">Mis preferencias</h2>
          <p>Llévalas a otro navegador en un archivo. No incluye tu sesión, tu correo ni ningún dato del sistema.</p>
          <div class="fila">
            <button type="button" id="exportar" (click)="exportar()">Exportar preferencias</button>
            <label for="importar">Importar desde un archivo <input #archivo type="file" id="importar" accept="application/json,.json" (change)="importar(archivo)" /></label>
          </div>
          @if (importado()) {
            <p class="aviso ok" role="status">Preferencias importadas. Ya están aplicadas.</p>
          }
          @if (errorImportar()) {
            <p class="aviso error" role="alert">Ese archivo no es un archivo de preferencias de AEDEX. No se cambió nada.</p>
          }
        </section>

        <section class="panel ancho" aria-labelledby="s-privacidad">
          <h2 id="s-privacidad">Privacidad y acerca de</h2>
          <p>El mapa base lo sirve Stadia Maps (y OpenStreetMap si falla): al verlo, tu navegador les envía tu dirección IP y la zona que estás mirando. No se envían datos de inspecciones ni de tu cuenta.</p>
          <p>AEDEX, panel web, versión {{ version }}.</p>
          <ul>
            @for (l of licencias; track l) {
              <li>{{ l }}</li>
            }
          </ul>
        </section>
      </div>
    </div>
  `,
  styles: `
    .contenido { max-width: 960px; margin: 0 auto; }
    .rejilla { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--espacio-4); }
    .panel { display: flex; flex-direction: column; gap: var(--espacio-4); }
    .ancho { grid-column: 1 / -1; }
    h2, p, ul, dl, dd { margin: 0; }
    ul { padding: 0 0 0 var(--espacio-5); }
    fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
    legend { padding: 0; margin: 0 0 var(--espacio-2); }
    .fila { display: flex; flex-wrap: wrap; gap: var(--espacio-1) var(--espacio-5); }
    label:not(.sobretitulo) { display: inline-flex; align-items: center; gap: var(--espacio-2); min-height: var(--control); font-weight: 400; }
    label input[type='radio'], label input[type='checkbox'] { width: 16px; height: 16px; padding: 0; }
    label[for='importar'] { flex-wrap: wrap; }
    .perfil { display: flex; align-items: center; gap: var(--espacio-4); }
    .avatar { display: grid; place-items: center; flex: none; width: 48px; height: 48px; border-radius: 50%; background: var(--acento-fondo); color: var(--acento-texto); font-weight: 700; }
    select { margin: calc(-1 * var(--espacio-2)) 0 0; }
    .ayuda { font-size: var(--letra-etiqueta); }
    dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--espacio-2) var(--espacio-4); }
    dt { color: var(--suave); }
    dd { overflow-wrap: anywhere; }
    @media (max-width: 800px) {
      .rejilla { grid-template-columns: minmax(0, 1fr); }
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
    this.grupo('texto', 'Tamaño del texto', [['normal', 'Normal'], ['grande', 'Grande']]),
    this.grupo('densidad', 'Densidad', [['comoda', 'Cómoda'], ['compacta', 'Compacta']]),
    { ...this.grupo('graficos', 'Gráficos 3D', [['auto', 'Automático'], ['alta', 'Alta calidad'], ['ligero', 'Ligero']]), ayuda: GRAFICO[this.valor().graficos] },
  ]);

  protected readonly mapa = computed<Grupo[]>(() => [
    this.grupo('mapaBase', 'Estilo del mapa base', [['tema', 'Según el tema'], ['claro', 'Claro'], ['oscuro', 'Oscuro']]),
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
