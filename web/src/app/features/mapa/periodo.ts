/** Qué lapso se mira en el mapa y qué se sabe de cada ovitrampa en él. Solo cálculo: nada de pantalla. */
import { semanaEpi } from '../../core/semana';
import { Umbrales, severidad } from './simbologia';
import { Densidad, Elemento, EstadoLectura } from './tipos';

/** En una lista basta el número; el código entero está en la ficha. */
export const codigoCorto = (id: string) => (id.startsWith('SIM-') ? `ovitrampa ${Number(id.split('-').at(-1)) || id}` : id);

export const DIA = 86_400_000;
const HORA = DIA / 24;
const SEMANA = 7 * DIA;
export const SEMANAS_VISTAS = 12;

/** 'dias' son los últimos 7 días; un número, el inicio de una semana epidemiológica. */
export type Eleccion = 'dias' | number;
export interface Lapso {
  desde: number;
  /** No incluido. */
  hasta: number;
}

export interface Lectura {
  nombre: string;
  fecha: number;
  huevos: number;
}
/** Una ovitrampa activa, como está en el registro. */
export interface Registrada {
  nombre: string;
  lugar: [number, number];
  zona: string;
  canton: string;
}
/** Lecturas de un lapso y las ovitrampas que el registro reconoce por su nombre. */
export interface Lecturas extends Lapso {
  lista: Lectura[];
  conocidas: ReadonlySet<string>;
  /** Las activas con sitio: el mapa base no trae las que se registraron a mano. */
  activas?: Registrada[];
}

export interface SemanaMapa extends Lapso {
  semana: number;
  focos: number;
  /** null: no se sabe cuántas se leyeron. */
  leidas: number | null;
}

const dentro = (ms: number, l: Lapso) => ms >= l.desde && ms < l.hasta;
export const fechaDe = (f: Elemento) => Date.parse(f.properties.fecha ?? '');
export const enLapso = (focos: Elemento[], l: Lapso) => focos.filter((f) => dentro(fechaDe(f), l));

/** Hoy y los seis días anteriores, por fecha de Ecuador (UTC-5, sin cambio de hora). */
export const ultimosDias = (ahora: number): Lapso => {
  const hoy = Math.floor((ahora - 5 * HORA) / DIA) * DIA + 5 * HORA;
  return { desde: hoy - 6 * DIA, hasta: ahora + 1 };
};

/** Las 12 semanas que terminan en la actual; con datos más viejos, en la última que los tiene. */
export function ventana(focos: Elemento[], ahora: number): Lapso[] {
  const ultimo = Math.max(...focos.map(fechaDe).filter((x) => x <= ahora));
  const actual = semanaEpi(new Date(ahora)).inicio.getTime();
  const conDatos = Number.isFinite(ultimo) ? semanaEpi(new Date(ultimo)).inicio.getTime() : actual;
  const fin = actual - conDatos >= SEMANAS_VISTAS * SEMANA ? conDatos : actual;
  return Array.from({ length: SEMANAS_VISTAS }, (_, i) => {
    const desde = fin - (SEMANAS_VISTAS - 1 - i) * SEMANA;
    return { desde, hasta: desde + SEMANA };
  });
}

/** Los últimos 7 días o, si en ellos no hay ningún foco, la última semana que sí tiene. */
export function eleccionInicial(focos: Elemento[], ahora: number): Eleccion {
  if (enLapso(focos, ultimosDias(ahora)).length) return 'dias';
  const fechas = focos.map(fechaDe).filter((x) => x <= ahora);
  return fechas.length ? semanaEpi(new Date(Math.max(...fechas))).inicio.getTime() : 'dias';
}

export const lapsoDe = (e: Eleccion, ahora: number): Lapso => (e === 'dias' ? ultimosDias(ahora) : { desde: e, hasta: e + SEMANA });

export function semanas(lapsos: Lapso[], focos: Elemento[], lecturas: Lecturas | null, suyas: ReadonlySet<string>): SemanaMapa[] {
  return lapsos.map((l) => ({
    ...l,
    semana: semanaEpi(new Date(l.desde)).semana,
    focos: enLapso(focos, l).length,
    leidas: lecturas ? new Set(lecturas.lista.filter((x) => dentro(x.fecha, l) && suyas.has(x.nombre)).map((x) => x.nombre)).size : null,
  }));
}

/** Las activas del registro que el mapa base no trae, para que las cuentas del mapa y del registro sean la misma. */
export function soloDelRegistro(activas: Registrada[], base: ReadonlySet<string>, barrios: ReadonlyMap<string, string>): Elemento[] {
  const barrioDe = new Map([...barrios].map(([id, nombre]) => [nombre, id]));
  return activas
    .filter((a) => !base.has(a.nombre))
    .map((a) => ({
      type: 'Feature',
      id: a.nombre,
      geometry: { type: 'Point', coordinates: a.lugar },
      properties: { capa: 'ovitrampas', source: 'REGISTRO', nombre: a.zona, canton: a.canton, barrio_id: barrioDe.get(a.zona) },
    }));
}

/**
 * Cada ovitrampa con lo que se sabe de ella en el lapso. Que no se haya leído no es lo mismo que
 * haberla leído sin huevos, y ninguna de las dos es «no se pudo saber».
 */
export function ovitrampasDe(ovitrampas: Elemento[], focos: Elemento[], lecturas: Lecturas | null, lapso: Lapso | null): Elemento[] {
  const porTrampa = new Map<string, Elemento[]>();
  for (const f of focos) {
    const id = f.properties.ovitrampa_id;
    if (id) porTrampa.set(id, [...(porTrampa.get(id) ?? []), f]);
  }
  const cubierto = lecturas && lapso && lapso.desde >= lecturas.desde && lapso.hasta <= lecturas.hasta ? lecturas : null;
  const leidas = new Map<string, { fecha: number; huevos: number }>();
  for (const l of cubierto?.lista ?? []) {
    if (!dentro(l.fecha, lapso!)) continue;
    const previa = leidas.get(l.nombre);
    leidas.set(l.nombre, { fecha: Math.max(l.fecha, previa?.fecha ?? 0), huevos: Math.max(l.huevos, previa?.huevos ?? 0) });
  }
  return ovitrampas.map((o) => {
    const suyos = porTrampa.get(o.id) ?? [];
    const leida = leidas.get(o.id);
    // Un filtro puede quitar el foco del mapa, pero no convierte la lectura en «sin huevos»
    const mayor = Math.max(leida?.huevos ?? 0, ...suyos.map((f) => f.properties.huevos ?? 0));
    const lectura: EstadoLectura = mayor > 0 ? 'con-huevos' : !cubierto?.conocidas.has(o.id) ? 'desconocida' : leida ? 'sin-huevos' : 'sin-lectura';
    const deLaMayor = suyos.find((f) => f.properties.huevos === mayor);
    const fecha = deLaMayor ? fechaDe(deLaMayor) : (leida?.fecha ?? 0);
    return {
      ...o,
      properties: {
        ...o.properties,
        lectura,
        focos: suyos.length,
        huevos: suyos.reduce((s, f) => s + (f.properties.huevos ?? 0), 0),
        mayor,
        fecha: fecha ? new Date(fecha).toISOString() : undefined,
      },
    };
  });
}

/** Las que tienen huevos, por el umbral de alerta que alcanzan y luego por huevos. Sin puntaje propio. */
export function prioridades(ovitrampas: Elemento[], u: Umbrales | null) {
  return ovitrampas
    .filter((o) => o.properties.lectura === 'con-huevos')
    .map((o) => ({ id: o.id, huevos: o.properties.mayor!, severidad: severidad(o.properties.mayor!, u), elemento: o }))
    .sort((a, b) => b.huevos - a.huevos || a.id.localeCompare(b.id));
}

/** La densidad por barrio que entrega la API, recalculada para el lapso con los mismos focos. */
export function densidadDe(lista: Densidad[], focos: Elemento[]): Densidad[] {
  return lista.map((b) => {
    const suyos = focos.filter((f) => f.properties.barrio_id === b.barrio_id);
    const huevos = suyos.reduce((s, f) => s + (f.properties.huevos ?? 0), 0);
    return {
      ...b,
      focos: suyos.length,
      huevos,
      ovitrampas_con_focos: new Set(suyos.map((f) => f.properties.ovitrampa_id)).size,
      focos_por_km2: b.area_km2 ? suyos.length / b.area_km2 : 0,
      huevos_por_km2: b.area_km2 ? huevos / b.area_km2 : 0,
    };
  });
}
