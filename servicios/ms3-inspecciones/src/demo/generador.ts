/**
 * Lecturas y reportes SIMULADOS, reproducibles: todo azar sale de un hash de la semilla y de lo que
 * se decide, así no depende del orden. Las reglas que convierten el riesgo provincial en IPO por
 * zona son un supuesto para la demostración, no un modelo calibrado.
 */
import { createHash } from 'node:crypto';
import { TIPOS_CRIADERO, TipoCriadero } from '../dominio';
import { Semana } from '../semana';
import { Nivel, SemanaPronostico } from './pronostico';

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
}

/** Proporción de ovitrampas positivas de una zona media según el nivel de riesgo. */
export const BASE_IPO: Record<Nivel, number> = { BAJO: 0.07, MEDIO: 0.18, ALTO: 0.36, MUY_ALTO: 0.55 };
/** Costa más alta, zona andina más baja. Los cantones que no figuran quedan sin lecturas. */
export const FACTOR_CANTON: Record<string, number> = {
  Machala: 1.3, Huaquillas: 1.2, 'Santa Rosa': 1.1, 'El Guabo': 1.05, Pasaje: 1, Arenillas: 0.9,
  Piñas: 0.35, Portovelo: 0.3, Zaruma: 0.25,
};
/** Las únicas que pueden juntar 3 ovitrampas con huevos (reincidencia). */
export const ZONAS_FOCO = ['sim-machala-centro', 'sim-machala-las-brisas', 'sim-huaquillas-oeste'];
export const ZONA_SIN_LECTURA_ACTUAL = 'sim-santa-rosa-sur';
/** En las demás zonas las positivas son siempre las mismas dos como mucho. */
const MAXIMO_FUERA_DE_FOCO = 2;
const REPORTES_POR_SEMANA = [7, 8, 9, 9, 11];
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
  semilla?: number;
}): { lecturas: LecturaDemo[]; reportes: ReporteDemo[] } {
  const { manifiesto, pronostico, ahora, tecnicoDemo, semilla = 42 } = opciones;
  /** [0, 1) */
  const azar = (...partes: (string | number)[]) => parseInt(hash(`${semilla}:${partes.join(':')}`).slice(0, 8), 16) / 2 ** 32;
  const media = pronostico.reduce((s, p) => s + p.casos, 0) / pronostico.length;
  const actual = pronostico.length - 1;
  /** Nada puede quedar en el futuro, ni siquiera un domingo de madrugada. */
  const enSemana = (s: Semana, fraccion: number) => {
    const fin = Math.max(s.desde.getTime() + 1000, Math.min(s.hasta.getTime(), ahora.getTime() - 60_000));
    return new Date(Math.floor(s.desde.getTime() + fraccion * (fin - s.desde.getTime())));
  };

  const zonas = manifiesto.zonas.map((zona, indice) => ({
    ...zona,
    indice,
    // Orden fijo por zona: las positivas tienden a repetir de una semana a otra
    trampas: manifiesto.trampas
      .filter((t) => t.zona_id === zona.id)
      .sort((a, b) => azar('orden', a.objeto_id) - azar('orden', b.objeto_id)),
  }));
  const conLecturas = zonas.filter((z) => z.canton in FACTOR_CANTON);

  const lecturas: LecturaDemo[] = [];
  pronostico.forEach(({ semana, nivel, casos }, w) => {
    const tendencia = Math.min(1.25, Math.max(0.75, media ? casos / media : 1));
    for (const zona of conLecturas) {
      if (w === actual && zona.id === ZONA_SIN_LECTURA_ACTUAL) continue;
      const foco = ZONAS_FOCO.includes(zona.id);
      const total = zona.trampas.length;
      const visitas = Math.min(total, Math.max(1, Math.round(total * (w === actual ? 0.75 : 0.9) + azar('visitas', zona.id, w) - 0.5)));
      const variacion = 0.85 + 0.3 * azar('variacion', zona.id, w);
      const objetivo = BASE_IPO[nivel] * tendencia * FACTOR_CANTON[zona.canton] * variacion * (foco ? 1.5 : 1);
      const esperado = Math.min(1, objetivo) * visitas;
      const positivas = Math.min(
        visitas,
        foco ? visitas : MAXIMO_FUERA_DE_FOCO,
        Math.floor(esperado) + (azar('resto', zona.id, w) < esperado % 1 ? 1 : 0),
      );
      const visitadas = [
        ...zona.trampas.slice(0, positivas),
        ...zona.trampas.slice(positivas).sort((a, b) => azar('visita', a.objeto_id, w) - azar('visita', b.objeto_id, w)),
      ].slice(0, visitas);

      visitadas.forEach((trampa, i) => {
        const r = (que: string) => azar(que, trampa.objeto_id, w);
        const huevos = i < positivas ? 6 + Math.floor(r('huevos') ** 2 * (foco ? 90 : 55)) : 0;
        const timestamp =
          w === actual
            ? enSemana(semana, ((zona.indice % 6) + (i + 1) / (visitas + 1)) / 6.2)
            : new Date(semana.desde.getTime() + (1 + (zona.indice % 5)) * DIA + 8 * HORA + (i * 11 + Math.floor(r('minuto') * 8)) * 60_000);
        lecturas.push({
          id: idDemo('lectura', semana.id, trampa.objeto_id),
          trampa,
          tecnico_id: zona.canton === 'Machala' ? tecnicoDemo : 900_001 + (zona.indice % 3),
          timestamp,
          // A pocos metros de la trampa, como un GPS de teléfono
          lng: redondear(trampa.lng + (r('lng') - 0.5) * 0.0001, 6),
          lat: redondear(trampa.lat + (r('lat') - 0.5) * 0.0001, 6),
          precision: 5 + Math.floor(r('precision') * 8),
          huevos,
          estado: huevos > 0 || r('agua') < 0.75 ? 'CON_AGUA' : 'SECA',
        });
      });
    }
  });

  const pesos = conLecturas.filter((z) => z.trampas.length);
  const pesoTotal = pesos.reduce((s, z) => s + FACTOR_CANTON[z.canton], 0);
  const zonaDe = (fraccion: number) => {
    let resto = fraccion * pesoTotal;
    return pesos.find((z) => (resto -= FACTOR_CANTON[z.canton]) < 0) ?? pesos[pesos.length - 1];
  };
  const reportes: ReporteDemo[] = pronostico.flatMap(({ semana }, w) =>
    Array.from({ length: REPORTES_POR_SEMANA[w] ?? 8 }, (_, i) => {
      const r = (que: string) => azar('reporte', que, semana.id, i);
      const zona = zonaDe(r('zona'));
      const trampa = zona.trampas[Math.floor(r('trampa') * zona.trampas.length)];
      return {
        id: idDemo('reporte', semana.id, String(i)),
        usuario_id: `sim-ciudadano-${String(((w * 7 + i * 5) % CIUDADANOS) + 1).padStart(2, '0')}`,
        tipo_criadero: TIPOS_CRIADERO[Math.floor(r('tipo') * TIPOS_CRIADERO.length)],
        lng: redondear(trampa.lng + (r('lng') - 0.5) * 0.004, 3),
        lat: redondear(trampa.lat + (r('lat') - 0.5) * 0.004, 3),
        creado_en:
          w === actual
            ? enSemana(semana, 0.05 + 0.9 * r('hora'))
            : new Date(semana.desde.getTime() + Math.floor(r('dia') * 7) * DIA + (8 + r('hora') * 11) * HORA),
        conFoto: r('foto') < 0.65,
      };
    }),
  );
  return { lecturas, reportes };
}
