/**
 * Lecturas y reportes SIMULADOS, reproducibles: todo azar sale de un hash de la semilla y de lo que
 * se decide, así no depende del orden. Las reglas que convierten el riesgo provincial, la altura, la
 * lluvia y las intervenciones en huevos son un supuesto para la demostración, no un modelo calibrado.
 */
import { createHash } from 'node:crypto';
import { CambioRevision, MOTIVOS_POR_ESTADO, Revision, TIPOS_CRIADERO, TipoCriadero } from '../dominio';
import { CIUDADANOS, InstalacionDemo, SUPERVISORES, altasDe, enHorarioDeOficina, horarioDe, instalacionesDe, semanaDeInstalacion } from './calendario';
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
  /** Falta si tag-service sembró sin el calendario de instalaciones. */
  instalada_en?: string;
}

/** [0, 1) según la semilla y lo que se decide. */
export type Azar = (...partes: (string | number)[]) => number;

export interface LecturaDemo {
  id: string;
  trampa: TrampaDemo;
  tecnico_id: number;
  /** Clave de quien la hizo; la siembra la cambia por su cuenta si se crearon las personas. */
  tecnico: string;
  timestamp: Date;
  /** Posterior si se capturó sin señal y se envió días después. */
  recibido_en: Date;
  lng: number;
  lat: number;
  precision: number;
  huevos: number;
  estado: 'CON_AGUA' | 'SECA';
  /** Número de foto de ovitrampa; siempre la misma en la misma ovitrampa. */
  foto?: number;
}

export interface ReporteDemo {
  id: string;
  usuario_id: string;
  tipo_criadero: TipoCriadero;
  lng: number;
  lat: number;
  creado_en: Date;
  conFoto: boolean;
  /** Número de foto dentro de las de su tipo. */
  foto?: number;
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
export const LECTURA_ATIPICA = { zona: 'sim-el-guabo-barbones', semana: 14 };
const REPORTES_POR_SEMANA = [5, 5, 5, 6, 6, 7, 7, 7, 8, 8, 8, 8, 9, 9, 9, 9, 9];
/** Fotos que hay de cada tipo de criadero (datos-demo/fotos). */
export const FOTOS_POR_TIPO = 3;
/** ovitrampa-1 a ovitrampa-4, todas con agua: si se cambia una foto por otra, hay que decir aquí si se ven huevos. */
export const FOTOS_DE_OVITRAMPA = [{ huevos: true }, { huevos: true }, { huevos: false }, { huevos: false }];
const VISITAS_CON_FOTO_POR_TRAMPA = 4;
export const USOS_POR_FOTO = 3;
const REPORTES_CON_FOTO = 50;
/** Una de cada diez visitas lleva foto. */
const VISITAS_CON_FOTO = 0.1;
/** Cantones que revisa la segunda persona de supervisión; el resto, la primera. */
const CANTONES_OESTE = ['Huaquillas', 'Arenillas', 'Las Lajas', 'Santa Rosa', 'Piñas', 'Portovelo', 'Balsas', 'Marcabelí'];
const DIA = 86_400_000;
const HORA = 3_600_000;

const hash = (texto: string) => createHash('sha256').update(texto).digest('hex');

export function idDemo(...partes: string[]): string {
  const h = hash(`datos-demo:${partes.join(':')}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export const azarDe = (semilla = 42): Azar => (...partes) => parseInt(hash(`${semilla}:${partes.join(':')}`).slice(0, 8), 16) / 2 ** 32;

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
}): { lecturas: LecturaDemo[]; reportes: ReporteDemo[]; intervenciones: IntervencionDemo[]; instalaciones: InstalacionDemo[] } {
  const { manifiesto, pronostico, ahora, tecnicoDemo, lluvia = [], semilla = 42 } = opciones;
  const azar = azarDe(semilla);
  const media = pronostico.reduce((s, p) => s + p.casos, 0) / pronostico.length;
  const actual = pronostico.length - 1;
  /** Nada puede quedar en el futuro. */
  const limite = ahora.getTime() - 60_000;
  const semanas = pronostico.map((p) => p.semana);
  const instalaciones = instalacionesDe(manifiesto, semanas, azar);
  const tecnicoDe = new Map(instalaciones.map((i) => [i.objeto_id, i.tecnico]));
  const instalada = semanaDeInstalacion(manifiesto);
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
    const horario = horarioDe(manifiesto, semana, azar);
    for (const zona of conLecturas) {
      // La primera lectura es la semana siguiente a instalarla
      if (w <= instalada.get(zona.id)!) continue;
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
        const timestamp = horario.get(trampa.objeto_id)!;
        if (timestamp.getTime() > limite) return;
        const envio = new Date(timestamp.getTime() + (1 + Math.floor(r('demora') * 3)) * DIA + 2 * HORA);
        lecturas.push({
          id: idDemo('lectura', semana.id, trampa.objeto_id),
          trampa,
          tecnico_id: zona.canton === 'Machala' ? tecnicoDemo : 900_001 + (zona.indice % 3),
          tecnico: tecnicoDe.get(trampa.objeto_id)!,
          timestamp,
          recibido_en: r('sin-senal') < 0.07 && envio.getTime() <= limite ? envio : timestamp,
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

  // Fotos: las cuatro por igual, cada una en visitas que dicen lo que se ve en ella y siempre la misma por ovitrampa
  const porFoto = Math.floor((lecturas.length * VISITAS_CON_FOTO) / FOTOS_DE_OVITRAMPA.length);
  const conSuFoto = new Set<string>();
  FOTOS_DE_OVITRAMPA.forEach(({ huevos }, foto) => {
    let quedan = porFoto;
    const orden = lecturas
      .filter((l) => l.estado === 'CON_AGUA' && l.huevos > 0 === huevos && !conSuFoto.has(l.trampa.objeto_id))
      .sort((a, b) => azar('foto-visita', a.id) - azar('foto-visita', b.id));
    const suyas = new Map<string, LecturaDemo[]>();
    for (const l of orden) suyas.set(l.trampa.objeto_id, [...(suyas.get(l.trampa.objeto_id) ?? []), l]);
    for (const [id, visitas] of suyas) {
      if (!quedan) break;
      const elegidas = visitas.slice(0, Math.min(quedan, VISITAS_CON_FOTO_POR_TRAMPA));
      for (const l of elegidas) l.foto = foto;
      quedan -= elegidas.length;
      conSuFoto.add(id);
    }
  });

  const pesoTotal = conLecturas.reduce((s, z) => s + altura(z.id), 0);
  const zonaDe = (fraccion: number) => {
    let resto = fraccion * pesoTotal;
    return conLecturas.find((z) => (resto -= altura(z.id)) < 0) ?? conLecturas[conLecturas.length - 1];
  };

  // Reportes: de quien ya tenía cuenta, de 07:00 a 20:00
  const altas = altasDe(semanas, azar);
  const deEseDia = new Map<string, number>();
  const quienReporta = (creado: Date, r: number): string => {
    const dia = new Date(creado.getTime() - 5 * HORA).toISOString().slice(0, 10);
    const registradas = CIUDADANOS.filter((c) => altas[c] < creado);
    const inicio = Math.floor(r * registradas.length);
    const persona = registradas.map((_, k) => registradas[(inicio + k) % registradas.length]).find((c) => !deEseDia.has(`${c} ${dia}`)) ?? registradas[inicio];
    deEseDia.set(`${persona} ${dia}`, 1);
    return persona;
  };
  const reportes: ReporteDemo[] = pronostico.flatMap(({ semana }, w) =>
    Array.from({ length: REPORTES_POR_SEMANA[w] ?? 8 }, (_, i): ReporteDemo[] => {
      const r = (que: string) => azar('reporte', que, semana.id, i);
      const creado_en = new Date(semana.desde.getTime() + Math.floor(r('dia') * 7) * DIA + Math.floor((7 + r('hora') * 13) * HORA));
      if (creado_en.getTime() > limite) return [];
      const zona = zonaDe(r('zona'));
      const trampa = zona.trampas[Math.floor(r('trampa') * zona.trampas.length)];
      return [{
        id: idDemo('reporte', semana.id, String(i)),
        usuario_id: quienReporta(creado_en, r('persona')),
        tipo_criadero: TIPOS_CRIADERO[Math.floor(r('tipo') * TIPOS_CRIADERO.length)],
        lng: redondear(trampa.lng + (r('lng') - 0.5) * 0.004, 3),
        lat: redondear(trampa.lat + (r('lat') - 0.5) * 0.004, 3),
        creado_en,
        conFoto: false,
        canton: zona.canton,
        respaldo: [redondear(trampa.lng, 3), redondear(trampa.lat, 3)],
      }];
    }).flat(),
  );

  // Cada foto, tres veces como mucho y nunca dos en el mismo cantón. De «Otro» no hay fotos
  const usos = new Map<string, number>();
  const enCanton = new Set<string>();
  let conFoto = 0;
  for (const rep of [...reportes].sort((a, b) => azar('foto', a.id) - azar('foto', b.id))) {
    if (conFoto === REPORTES_CON_FOTO) break;
    if (rep.tipo_criadero === 'OTRO') continue;
    const clave = (n: number) => `${rep.tipo_criadero} ${n}`;
    const libres = Array.from({ length: FOTOS_POR_TIPO }, (_, n) => n)
      .filter((n) => (usos.get(clave(n)) ?? 0) < USOS_POR_FOTO && !enCanton.has(`${rep.canton} ${clave(n)}`))
      .sort((a, b) => (usos.get(clave(a)) ?? 0) - (usos.get(clave(b)) ?? 0));
    if (!libres.length) continue;
    Object.assign(rep, { conFoto: true, foto: libres[0] });
    usos.set(clave(libres[0]), (usos.get(clave(libres[0])) ?? 0) + 1);
    enCanton.add(`${rep.canton} ${clave(libres[0])}`);
    conFoto++;
  }

  /** Primero se toma y, días después, se cierra, siempre en horario de oficina. Los últimos quedan abiertos. */
  const revisionDe = ({ id, creado_en, conFoto, canton }: ReporteDemo): Revision | undefined => {
    const r = (que: string) => azar('revision', que, id);
    const revisor_id = SUPERVISORES[CANTONES_OESTE.includes(canton) ? 1 : 0];
    const tomado = enHorarioDeOficina(creado_en.getTime() + (2 + r('demora') * 60) * HORA, r('manana'));
    if (tomado.getTime() > limite) return undefined;
    const historial: CambioRevision[] = [{ estado: 'EN_REVISION', revisor_id, en: tomado }];
    // A quien se le pide corregir se le espera unas semanas; lo anterior ya está cerrado
    const corregir = ahora.getTime() - creado_en.getTime() < 24 * DIA && r('estado') < 0.2;
    const cerrado = enHorarioDeOficina(tomado.getTime() + (corregir ? 1 + r('cierre') * 5 : 20 + r('cierre') * 90) * HORA, r('tarde'));
    if (cerrado.getTime() <= limite) {
      const estado = corregir ? 'POR_CORREGIR' : r('final') < 0.78 ? 'ATENDIDO' : 'DESCARTADO';
      // Las fotos son nítidas y del tipo que dicen: el motivo no puede contradecirlas
      const motivos: readonly string[] =
        estado === 'ATENDIDO' ? MOTIVOS_POR_ESTADO.ATENDIDO
          : estado === 'POR_CORREGIR' ? ['UBICACION_DUDOSA']
            : conFoto ? ['DUPLICADO'] : ['NO_ES_CRIADERO', 'DUPLICADO'];
      historial.push({ estado, motivo: motivos[Math.floor(r('motivo') * motivos.length)], revisor_id, en: cerrado });
    }
    const { en, ...ultimo } = historial[historial.length - 1];
    return { ...ultimo, actualizado_en: en, historial };
  };
  for (const rep of reportes) {
    const revision = revisionDe(rep);
    if (revision) rep.revision = revision;
  }
  return { lecturas, reportes, intervenciones, instalaciones };
}

/** Misma huella, mismos datos. No depende de firmas ni de cuándo se sembró. */
export function huellaDe({ lecturas, reportes, intervenciones, instalaciones }: ReturnType<typeof generar>): string {
  return hash(JSON.stringify([
    lecturas.map((l) => [l.id, l.timestamp, l.recibido_en, l.lng, l.lat, l.precision, l.huevos, l.estado, l.tecnico, l.foto ?? null]),
    reportes.map((r) => [r.id, r.usuario_id, r.tipo_criadero, r.lng, r.lat, r.creado_en, r.foto ?? null, r.revision ?? null]),
    intervenciones,
    instalaciones,
  ])).slice(0, 16);
}
