/**
 * Lecturas y reportes SIMULADOS, reproducibles: todo azar sale de un hash de la semilla y de lo que
 * se decide, así no depende del orden. Las reglas que convierten el riesgo provincial, la altura, la
 * lluvia y las intervenciones en huevos son un supuesto para la demostración, no un modelo calibrado.
 */
import { createHash } from 'node:crypto';
import { EstadoRevision, MOTIVOS_POR_ESTADO, Revision, TIPOS_CRIADERO, TipoCriadero } from '../dominio';
import { Semana } from '../semana';
import { BASE_IPO, SemanaPronostico } from './pronostico';
import { ALTURA_ZONA, PLAN_INTERVENCIONES, TipoIntervencion, efectoIntervencion, factorAltura } from './territorio';

/** Lo que entrega tag-service al sembrar. */
export interface Manifiesto {
  lote: string;
  zonas: { id: string; canton: string; nombre: string; geom: { type: 'Polygon'; coordinates: [number, number][][] } }[];
  trampas: TrampaDemo[];
}

export interface TrampaDemo {
  objeto_id: string;
  nombre: string;
  firma: string;
  zona_id: string;
  lng: number;
  lat: number;
  actualizado_en: string;
}

export interface LecturaDemo {
  id: string;
  trampa: TrampaDemo;
  tecnico_id: number;
  timestamp: Date;
  /** Posterior si se capturó sin señal y se envió días después. */
  recibido_en: Date;
  lng: number;
  lat: number;
  precision: number;
  huevos: number;
  estado: 'CON_AGUA' | 'SECA';
}

export interface ReporteDemo {
  id: string;
  usuario_id: string;
  tipo_criadero: TipoCriadero;
  lng: number;
  lat: number;
  creado_en: Date;
  conFoto: boolean;
  /** De la ovitrampa cercana; la siembra lo confirma con los límites oficiales. */
  canton: string;
  /** Punto de la ovitrampa, redondeado igual: se usa si el del reporte cae fuera de la provincia. */
  respaldo: [number, number];
  revision?: Revision;
}

export interface IntervencionDemo {
  id: string;
  zona_id: string;
  canton: string;
  tipo: TipoIntervencion;
  fecha: Date;
}

export { BASE_IPO };
/** Las únicas que pueden juntar 3 ovitrampas con huevos (reincidencia). */
export const ZONAS_FOCO = ['sim-machala-centro', 'sim-machala-las-brisas', 'sim-huaquillas-oeste'];
export const ZONA_SIN_LECTURA_ACTUAL = 'sim-santa-rosa-sur';
/** En las demás zonas las positivas son siempre las mismas dos como mucho. */
const MAXIMO_FUERA_DE_FOCO = 2;
/** Parte de las zonas que se queda sin visita en una semana cualquiera (nunca en las tres últimas). */
const SIN_VISITA = 0.06;
/** Un conteo muy alto, para que haya un valor atípico que revisar. */
export const LECTURA_ATIPICA = { zona: 'sim-el-guabo-barbones', semana: 9 };
const REVISOR = 'sim-supervision';
const REPORTES_POR_SEMANA = [5, 5, 6, 6, 7, 6, 7, 7, 8, 9, 9, 11];
const CIUDADANOS = 18;
const DIA = 86_400_000;
const HORA = 3_600_000;

const hash = (texto: string) => createHash('sha256').update(texto).digest('hex');

export function idDemo(...partes: string[]): string {
  const h = hash(`datos-demo:${partes.join(':')}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const redondear = (grados: number, decimales: number) => Math.round(grados * 10 ** decimales) / 10 ** decimales;

export function generar(opciones: {
  manifiesto: Manifiesto;
  /** De la semana más antigua a la actual. */
  pronostico: SemanaPronostico[];
  ahora: Date;
  tecnicoDemo: number;
  /** Lluvia de 2 y 3 semanas antes de cada semana, en mm; sin ella no influye. */
  lluvia?: (number | null)[];
  semilla?: number;
}): { lecturas: LecturaDemo[]; reportes: ReporteDemo[]; intervenciones: IntervencionDemo[] } {
  const { manifiesto, pronostico, ahora, tecnicoDemo, lluvia = [], semilla = 42 } = opciones;
  /** [0, 1) */
  const azar = (...partes: (string | number)[]) => parseInt(hash(`${semilla}:${partes.join(':')}`).slice(0, 8), 16) / 2 ** 32;
  const media = pronostico.reduce((s, p) => s + p.casos, 0) / pronostico.length;
  const actual = pronostico.length - 1;
  /** Nada puede quedar en el futuro, ni siquiera un domingo de madrugada. */
  const enSemana = (s: Semana, fraccion: number) => {
    const fin = Math.max(s.desde.getTime() + 1000, Math.min(s.hasta.getTime(), ahora.getTime() - 60_000));
    const ms = Math.floor(s.desde.getTime() + fraccion * (fin - s.desde.getTime()));
    // De 08:00 a 17:00, si a esa hora ya pasó
    const dia = Math.floor((ms - s.desde.getTime()) / DIA);
    const deDia = Math.floor(s.desde.getTime() + dia * DIA + 8 * HORA + (((ms - s.desde.getTime()) % DIA) * 9) / 24);
    return new Date(deDia < fin ? deDia : ms);
  };
  const conDato = lluvia.filter((v): v is number => v !== null);
  const lluviaMedia = conDato.reduce((a, b) => a + b, 0) / conDato.length;
  /** 1 es la lluvia normal de estas semanas; sin dato, 1. */
  const humedad = (w: number) => (lluviaMedia > 0 && lluvia[w] != null ? lluvia[w]! / lluviaMedia : 1);

  const zonas = manifiesto.zonas.map((zona, indice) => ({
    ...zona,
    indice,
    // Orden fijo por zona: las positivas tienden a repetir de una semana a otra
    trampas: manifiesto.trampas
      .filter((t) => t.zona_id === zona.id)
      .sort((a, b) => azar('orden', a.objeto_id) - azar('orden', b.objeto_id)),
  }));
  const conLecturas = zonas.filter((z) => z.trampas.length);
  const altura = (id: string) => factorAltura(ALTURA_ZONA[id] ?? 0);

  const intervenciones: IntervencionDemo[] = PLAN_INTERVENCIONES.flatMap(({ zona: id, semana: w, tipo }) => {
    const zona = conLecturas.find((z) => z.id === id);
    if (!zona || !pronostico[w]) return [];
    const { semana } = pronostico[w];
    return [{ id: idDemo('intervencion', semana.id, id), zona_id: id, canton: zona.canton, tipo, fecha: new Date(semana.desde.getTime() + 6 * DIA + 9 * HORA) }];
  });
  const efecto = (id: string, w: number) =>
    PLAN_INTERVENCIONES.filter((p) => p.zona === id).reduce((f, p) => f * efectoIntervencion(w - p.semana), 1);

  const lecturas: LecturaDemo[] = [];
  pronostico.forEach(({ semana, nivel, casos, base = BASE_IPO[nivel] }, w) => {
    const tendencia = Math.min(1.25, Math.max(0.75, media ? casos / media : 1));
    const agua = Math.min(1.25, Math.max(0.75, 0.6 + 0.4 * humedad(w)));
    const conAgua = Math.min(0.9, Math.max(0.6, 0.6 + 0.15 * humedad(w)));
    for (const zona of conLecturas) {
      if (w === actual && zona.id === ZONA_SIN_LECTURA_ACTUAL) continue;
      const atipica = zona.id === LECTURA_ATIPICA.zona && w === LECTURA_ATIPICA.semana;
      if (w < actual - 2 && !atipica && azar('sin-visita', zona.id, w) < SIN_VISITA) continue;
      const control = efecto(zona.id, w);
      const foco = ZONAS_FOCO.includes(zona.id);
      const total = zona.trampas.length;
      const visitas = Math.min(total, Math.max(1, Math.round(total * (w === actual ? 0.8 : 0.9) + azar('visitas', zona.id, w) - 0.5)));
      const variacion = 0.85 + 0.3 * azar('variacion', zona.id, w);
      const objetivo = base * tendencia * agua * altura(zona.id) * control * variacion * (foco ? 1.5 : 1);
      const esperado = Math.min(1, objetivo) * visitas;
      const positivas = Math.min(
        visitas,
        foco ? visitas : MAXIMO_FUERA_DE_FOCO,
        Math.max(atipica ? 1 : 0, Math.floor(esperado) + (azar('resto', zona.id, w) < esperado % 1 ? 1 : 0)),
      );
      const visitadas = [
        ...zona.trampas.slice(0, positivas),
        ...zona.trampas.slice(positivas).sort((a, b) => azar('visita', a.objeto_id, w) - azar('visita', b.objeto_id, w)),
      ].slice(0, visitas);

      visitadas.forEach((trampa, i) => {
        const r = (que: string) => azar(que, trampa.objeto_id, w);
        const huevos =
          i >= positivas ? 0
            : atipica && i === 0 ? 180 + Math.floor(r('huevos') * 40)
              : 6 + Math.floor(r('huevos') ** 2 * (foco ? 90 : 55) * Math.sqrt(control));
        const timestamp =
          w === actual
            ? enSemana(semana, ((zona.indice % 6) + (i + 1) / (visitas + 1)) / 6.2)
            : new Date(semana.desde.getTime() + (1 + (zona.indice % 5)) * DIA + 8 * HORA + (i * 11 + Math.floor(r('minuto') * 8)) * 60_000);
        const envio = new Date(timestamp.getTime() + (1 + Math.floor(r('demora') * 3)) * DIA + 2 * HORA);
        lecturas.push({
          id: idDemo('lectura', semana.id, trampa.objeto_id),
          trampa,
          tecnico_id: zona.canton === 'Machala' ? tecnicoDemo : 900_001 + (zona.indice % 3),
          timestamp,
          recibido_en: r('sin-senal') < 0.07 && envio.getTime() < ahora.getTime() - 60_000 ? envio : timestamp,
          // A pocos metros de la trampa, como un GPS de teléfono
          lng: redondear(trampa.lng + (r('lng') - 0.5) * 0.0001, 6),
          lat: redondear(trampa.lat + (r('lat') - 0.5) * 0.0001, 6),
          precision: 5 + Math.floor(r('precision') * 8),
          huevos,
          estado: huevos > 0 || r('agua') < conAgua ? 'CON_AGUA' : 'SECA',
        });
      });
    }
  });

  const pesoTotal = conLecturas.reduce((s, z) => s + altura(z.id), 0);
  const zonaDe = (fraccion: number) => {
    let resto = fraccion * pesoTotal;
    return conLecturas.find((z) => (resto -= altura(z.id)) < 0) ?? conLecturas[conLecturas.length - 1];
  };
  /** Los antiguos casi todos resueltos; los de los últimos días, sin revisar. */
  const revisionDe = (creado: Date, conFoto: boolean, r: (que: string) => number): Revision | undefined => {
    const en = new Date(creado.getTime() + (20 + r('demora') * 76) * HORA);
    if (en.getTime() > ahora.getTime() - 60_000) return undefined;
    const suerte = r('estado');
    const estado: EstadoRevision | null =
      suerte < 0.55 ? 'ATENDIDO' : suerte < 0.72 ? 'DESCARTADO' : suerte < 0.82 ? 'EN_REVISION' : suerte < 0.9 ? 'POR_CORREGIR' : null;
    if (!estado) return undefined;
    const motivos: readonly string[] =
      estado === 'EN_REVISION' ? []
        : estado === 'DESCARTADO' ? (conFoto ? ['FOTO_NO_CLARA', 'NO_ES_CRIADERO'] : ['DUPLICADO'])
          : MOTIVOS_POR_ESTADO[estado as 'ATENDIDO' | 'POR_CORREGIR'];
    const cambio = { estado, ...(motivos.length && { motivo: motivos[Math.floor(r('motivo') * motivos.length)] }), revisor_id: REVISOR };
    return { ...cambio, actualizado_en: en, historial: [{ ...cambio, en }] };
  };
  const reportes: ReporteDemo[] = pronostico.flatMap(({ semana }, w) =>
    Array.from({ length: REPORTES_POR_SEMANA[w] ?? 8 }, (_, i) => {
      const r = (que: string) => azar('reporte', que, semana.id, i);
      const zona = zonaDe(r('zona'));
      const trampa = zona.trampas[Math.floor(r('trampa') * zona.trampas.length)];
      const creado_en =
        w === actual
          ? enSemana(semana, 0.05 + 0.9 * r('hora'))
          : new Date(semana.desde.getTime() + Math.floor(r('dia') * 7) * DIA + (8 + r('hora') * 11) * HORA);
      const conFoto = r('foto') < 0.65;
      const revision = revisionDe(creado_en, conFoto, r);
      return {
        id: idDemo('reporte', semana.id, String(i)),
        usuario_id: `sim-ciudadano-${String(((w * 7 + i * 5) % CIUDADANOS) + 1).padStart(2, '0')}`,
        tipo_criadero: TIPOS_CRIADERO[Math.floor(r('tipo') * TIPOS_CRIADERO.length)],
        lng: redondear(trampa.lng + (r('lng') - 0.5) * 0.004, 3),
        lat: redondear(trampa.lat + (r('lat') - 0.5) * 0.004, 3),
        creado_en,
        conFoto,
        canton: zona.canton,
        respaldo: [redondear(trampa.lng, 3), redondear(trampa.lat, 3)],
        ...(revision && { revision }),
      };
    }),
  );
  return { lecturas, reportes, intervenciones };
}

/** Misma huella, mismos datos. No depende de firmas ni de cuándo se sembró. */
export function huellaDe({ lecturas, reportes, intervenciones }: ReturnType<typeof generar>): string {
  return hash(JSON.stringify([
    lecturas.map((l) => [l.id, l.timestamp, l.recibido_en, l.lng, l.lat, l.precision, l.huevos, l.estado]),
    reportes.map((r) => [r.id, r.usuario_id, r.tipo_criadero, r.lng, r.lat, r.creado_en, r.conFoto, r.revision ?? null]),
    intervenciones,
  ])).slice(0, 16);
}
