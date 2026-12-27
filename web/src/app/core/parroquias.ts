import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Alerta, AlertasApi, Trampa } from './alertas-api';
import { Canton } from './canton';
import { PROVINCIA } from './cantones';
import { Config } from './config';

export interface Urbana {
  codigo: string;
  nombre: string;
  /** Lleva el cantón si el nombre se repite en otro. */
  etiqueta: string;
  nota?: string;
}

export interface Parroquia extends Omit<Urbana, 'nota'> {
  canton: string;
  cabecera: boolean;
  area_km2: number;
  /** Subdivisión de esta parroquia: detalla una parte, no se suma aparte. */
  urbanas: Urbana[];
}

export interface FuentesParroquias {
  oficiales: { fuente: string; licencia: string; edicion: string };
  /** null: no está instalada la capa de urbanas. */
  urbanas: { fuente: string; licencia: string } | null;
}

export interface ConteoParroquia {
  codigo: string;
  ovitrampas: number;
  leidas: number;
  positivas: number;
  inspecciones: number;
  huevos: number;
}

/** Contorno simplificado, solo para dibujar. */
export interface Contorno {
  type: 'Feature';
  id: string;
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: any };
  properties: { capa: 'oficial' | 'urbana'; nombre: string; etiqueta: string; canton: string };
}

export interface ParroquiaElegida extends Urbana {
  canton: string;
  urbana: boolean;
}

/** Lo que hay que saber al leer una cifra de cabecera; se dice en la barra y en el mapa. */
export const TEXTO_CABECERA =
  'Cada cabecera cantonal incluye sus parroquias urbanas (por ejemplo, Puerto Bolívar en Machala y Hualtaco en Huaquillas).';

/** ¿La ovitrampa está en esa parroquia, oficial o urbana? */
export const enParroquia = (codigo: string, t: Pick<Trampa, 'parroquia_id' | 'urbana_id'> | undefined): boolean =>
  !!t && (t.parroquia_id === codigo || t.urbana_id === codigo);

/**
 * Las alertas de una ovitrampa son de su parroquia. Las de una zona entera no dicen en qué ovitrampas:
 * se muestran si la zona tiene alguna en la parroquia.
 */
export function filtroAlertas(trampas: Trampa[]): (a: Pick<Alerta, 'objeto_id' | 'zona_id'>) => boolean {
  const [ids, zonas] = [new Set(trampas.map((t) => t.objeto_id)), new Set(trampas.map((t) => t.zona_id))];
  return (a) => (a.objeto_id ? ids.has(a.objeto_id) : zonas.has(a.zona_id));
}
/** Para pedirlas al servidor: `zona_id` admite varias separadas por comas. */
export const zonasDe = (trampas: Trampa[]) => [...new Set(trampas.map((t) => t.zona_id))].sort();

/** Parroquia elegida en la barra. Solo vale dentro de su cantón: al cambiar de cantón se olvida. */
@Injectable({ providedIn: 'root' })
export class Parroquias {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);
  private readonly api = inject(AlertasApi);
  private readonly canton = inject(Canton).actual;

  private readonly todas = signal<Parroquia[]>([]);
  private readonly origen = signal<FuentesParroquias | null>(null);
  private readonly situacion = signal<'sin-pedir' | 'cargando' | 'ok' | 'error'>('sin-pedir');
  /** Se olvida al cambiar de cantón: al volver a él se ve entero. */
  private readonly codigo = linkedSignal({ source: () => this.canton().id, computation: () => '' });
  private readonly registro = signal<Trampa[] | 'cargando' | 'error' | null>(null);

  private readonly formas = signal<Contorno[]>([]);
  readonly contornosFallidos = signal(false);

  /** Toda la provincia, para asignar parroquias a un técnico. */
  readonly lista = this.todas.asReadonly();
  readonly fuentes = this.origen.asReadonly();
  readonly estado = this.situacion.asReadonly();
  /** Las del cantón de la barra; en toda la provincia no se elige parroquia. */
  readonly delCanton = computed(() => {
    const c = this.canton();
    return c.id === PROVINCIA ? [] : this.todas().filter((p) => p.canton === c.nombre);
  });
  readonly elegida = computed<ParroquiaElegida | null>(() => {
    const codigo = this.codigo();
    for (const p of this.delCanton()) {
      if (p.codigo === codigo) return { codigo, nombre: p.nombre, etiqueta: p.etiqueta, canton: p.canton, urbana: false };
      const u = p.urbanas.find((x) => x.codigo === codigo);
      if (u) return { ...u, canton: p.canton, urbana: true };
    }
    return null;
  });
  /**
   * Todo lo que hay en la elegida, también lo retirado: sus lecturas y alertas siguen contando.
   * null si no hay ninguna elegida o aún no se sabe.
   */
  readonly trampas = computed(() => {
    const [p, r] = [this.elegida(), this.registro()];
    return p && Array.isArray(r) ? r.filter((t) => enParroquia(p.codigo, t)) : null;
  });
  readonly activas = computed(() => this.trampas()?.filter((t) => t.tipo === 'OVITRAMPA' && t.estado === 'ACTIVO') ?? null);
  /** Los contornos del cantón de la barra: primero los oficiales, encima los urbanos. */
  readonly contornos = computed(() => (this.canton().id === PROVINCIA ? [] : this.formas().filter((f) => f.properties.canton === this.canton().nombre)));
  readonly contornoElegido = computed(() => this.contornos().find((f) => f.id === this.elegida()?.codigo) ?? null);
  /** Por el nombre con el que salen en el mapa; null si no se sabe todavía. */
  readonly porNombre = computed(() => {
    const r = this.registro();
    return Array.isArray(r) ? new Map(r.flatMap((t) => (t.nombre ? [[t.nombre, t] as const] : []))) : null;
  });
  /** Nombres de las ovitrampas de la elegida; null si no hay ninguna elegida. */
  readonly nombres = computed(() => (this.elegida() ? new Set((this.trampas() ?? []).flatMap((t) => (t.nombre ? [t.nombre] : []))) : null));
  readonly trampasFallidas = computed(() => !!this.elegida() && this.registro() === 'error');

  /** Se pide la primera vez que hace falta, y otra vez si falló. */
  async cargar(): Promise<void> {
    if (this.situacion() === 'cargando' || this.situacion() === 'ok') return;
    this.situacion.set('cargando');
    try {
      const r = await firstValueFrom(
        this.http.get<{ fuentes: FuentesParroquias; parroquias: Parroquia[] }>(this.config.api('/api/parroquias')),
      );
      this.todas.set(r.parroquias);
      this.origen.set(r.fuentes);
      this.situacion.set('ok');
    } catch {
      this.situacion.set('error');
    }
  }

  /** Lecturas de una semana en la elegida, contadas por el servidor con las mismas inspecciones que las listas. */
  async conteo(codigo: string, desde: Date, hasta: Date): Promise<ConteoParroquia> {
    const params = { desde: desde.toISOString(), hasta: hasta.toISOString() };
    const r = await firstValueFrom(
      this.http.get<{ parroquias: (ConteoParroquia & { urbanas: ConteoParroquia[] })[] }>(this.config.api('/api/parroquias/resumen'), { params }),
    );
    const suyo = r.parroquias.flatMap((p) => [p, ...p.urbanas]).find((p) => p.codigo === codigo);
    if (!suyo) throw new Error('parroquia desconocida');
    return suyo;
  }

  /** Lo que necesita el mapa: contornos, lista y en qué parroquia está cada ovitrampa. */
  async cargarContornos(): Promise<void> {
    void this.cargar();
    if (!Array.isArray(this.registro())) void this.cargarTrampas();
    if (this.formas().length) return;
    try {
      this.contornosFallidos.set(false);
      const r = await firstValueFrom(this.http.get<{ features: Contorno[] }>(this.config.api('/api/parroquias/geojson')));
      this.formas.set(r.features);
    } catch {
      this.contornosFallidos.set(true);
    }
  }

  /** Vacío: todo el cantón. */
  elegir(codigo: string): void {
    this.codigo.set(codigo);
    if (codigo) void this.cargarTrampas();
  }

  private pidiendo = false;
  /** Cada vez que se elige una: pudo instalarse otra ovitrampa entretanto. */
  async cargarTrampas(): Promise<void> {
    if (this.pidiendo) return;
    this.pidiendo = true;
    // Lo que ya se sabía sigue a la vista mientras llega lo nuevo
    if (!Array.isArray(this.registro())) this.registro.set('cargando');
    try {
      this.registro.set((await Promise.all([this.api.trampas(), this.api.trampas('INACTIVO'), this.api.trampas('RETIRADO')])).flat());
    } catch {
      if (!Array.isArray(this.registro())) this.registro.set('error');
    } finally {
      this.pidiendo = false;
    }
  }
}
