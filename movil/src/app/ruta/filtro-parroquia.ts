import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { ActionSheetController, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline } from 'ionicons/icons';
import { Parroquia, Parroquias, TEXTO_CABECERA, enParroquia } from '../core/parroquias';
import { Trampa } from '../core/trampas';

export interface OpcionParroquia {
  codigo: string;
  texto: string;
}

/** Las parroquias que tienen algo en la ruta, por cantón, con cuántas. Las urbanas van detrás de su cabecera. */
export function opcionesDe(parroquias: readonly Parroquia[], trampas: readonly Trampa[]): OpcionParroquia[] {
  const cuantas = (codigo: string) => trampas.filter((t) => enParroquia(codigo, t)).length;
  return [...parroquias]
    .sort((a, b) => a.canton.localeCompare(b.canton, 'es') || Number(b.cabecera) - Number(a.cabecera) || a.etiqueta.localeCompare(b.etiqueta, 'es'))
    .flatMap((p) => [
      { codigo: p.codigo, texto: p.etiqueta.includes('(') ? p.etiqueta : `${p.etiqueta} (${p.etiqueta === p.canton ? 'cabecera' : p.canton})` },
      // Aquí el cantón ya va detrás: sobra el que la etiqueta lleva entre paréntesis si el nombre se repite
      ...p.urbanas.map((u) => ({ codigo: u.codigo, texto: `${u.etiqueta.replace(/ \((?!Matriz)[^)]*\)$/, '')}, urbana de ${p.canton}` })),
    ])
    .map((o) => ({ ...o, n: cuantas(o.codigo) }))
    .filter((o) => o.n)
    .map(({ codigo, texto, n }) => ({ codigo, texto: `${texto}: ${n}` }));
}

/** Botón «Mis parroquias» o «Todas las parroquias». Si la ruta no trae parroquias (copia antigua, demostración), no aparece. */
@Component({
  selector: 'app-filtro-parroquia',
  imports: [IonIcon],
  styles: `
    button { display: inline-flex; align-items: center; gap: var(--espacio-1); min-height: var(--tactil); padding: 0 var(--espacio-3); border: 0; border-radius: var(--radio-s);
      background: var(--neutro-fondo); color: var(--titulo); font: inherit; font-size: var(--letra-detalle); text-align: left; }
    p { margin: var(--espacio-2) 0 0; color: var(--suave); font-size: var(--letra-detalle); }
    .puesto { background: var(--acento-fondo); color: var(--acento-texto); font-weight: var(--peso-etiqueta); }
  `,
  template: `
    @if (opciones().length || conMias()) {
      <button type="button" [class.puesto]="parroquias.elegida()" (click)="abrir()">
        {{ parroquias.elegida() ? 'Solo ' + parroquias.nombre() : parroquias.mias() ? 'Mis parroquias' : 'Todas las parroquias' }}<ion-icon name="chevron-down-outline" aria-hidden="true" />
      </button>
    }
    @if (parroquias.asignadas()?.length === 0) {
      <p>Aún no tienes parroquias asignadas: ves todas.</p>
    }
  `,
})
export class FiltroParroquia {
  private readonly hojas = inject(ActionSheetController);
  protected readonly parroquias = inject(Parroquias);
  /** La ruta entera, sin filtrar. */
  readonly trampas = input.required<Trampa[]>();
  protected readonly conMias = computed(() => !!this.parroquias.asignadas()?.length);
  readonly opciones = computed(() => opcionesDe(this.parroquias.datos()?.parroquias ?? [], this.trampas()));

  constructor() {
    addIcons({ chevronDownOutline });
    effect(() => {
      const lista = this.trampas();
      if (!lista.some((t) => t.parroquia_id)) return;
      untracked(() => void this.parroquias.cargar());
    });
    // Una parroquia que ya no tiene nada en la ruta dejaría la pantalla vacía sin explicación
    effect(() => {
      const [lista, codigo] = [this.trampas(), this.parroquias.elegida()];
      if (codigo && lista.length && !lista.some((t) => enParroquia(codigo, t))) this.parroquias.elegida.set('');
    });
  }

  async abrir(): Promise<void> {
    const hoja = await this.hojas.create({
      header: 'Parroquias con ovitrampas en tu ruta',
      subHeader: this.parroquias.fuentes()?.urbanas ? 'Las urbanas ya cuentan en su cabecera.' : TEXTO_CABECERA,
      buttons: [
        ...(this.conMias()
          ? [{ text: 'Mis parroquias', handler: () => this.parroquias.verMias() }, { text: 'Ver todas', handler: () => this.parroquias.verTodas() }]
          : [{ text: 'Todas las parroquias', handler: () => this.parroquias.verTodas() }]),
        ...this.opciones().map((o) => ({ text: o.texto, handler: () => this.parroquias.elegida.set(o.codigo) })),
        { text: 'Cancelar', role: 'cancel' },
      ],
    });
    await hoja.present();
  }
}
