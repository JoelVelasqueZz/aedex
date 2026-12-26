import { TECNICOS } from './calendario';
import { Entradas, leerEntradas } from './entradas';
import { Manifiesto, generar, huellaDe } from './generador';

/** Lo que saldría con esa fecha, sin tocar ninguna base. */
export function simularDemo({ manifiesto, entradas, ahora, tecnico }: { manifiesto: Manifiesto; entradas: Entradas; ahora: Date; tecnico: number }) {
  const { serie, lluvia } = leerEntradas(entradas, ahora);
  const datos = generar({ manifiesto, pronostico: serie, lluvia, ahora, tecnicoDemo: tecnico });
  const cantonDe = new Map(manifiesto.zonas.map((z) => [z.id, z.canton]));
  const cuenta = (l: typeof datos.lecturas) => ({
    lecturas: l.length, con_huevos: l.filter((x) => x.huevos > 0).length, huevos: l.reduce((s, x) => s + x.huevos, 0),
  });
  return {
    fecha_fin: entradas.fecha_fin,
    huella: huellaDe(datos),
    ...cuenta(datos.lecturas),
    reportes: datos.reportes.length,
    reportes_con_foto: datos.reportes.filter((r) => r.conFoto).length,
    lecturas_con_foto: datos.lecturas.filter((l) => l.foto !== undefined).length,
    tecnicos: TECNICOS.map((t) => ({
      tecnico: t,
      ovitrampas: datos.instalaciones.filter((i) => i.tecnico === t).length,
      lecturas: datos.lecturas.filter((l) => l.tecnico === t).length,
    })),
    intervenciones: datos.intervenciones.map((i) => ({ zona: i.zona_id, tipo: i.tipo, fecha: i.fecha })),
    semanas: serie.map((s, w) => ({
      semana: s.semana.id, nivel: s.nivel, casos: s.casos, lluvia_mm: lluvia[w],
      ...cuenta(datos.lecturas.filter((l) => l.timestamp >= s.semana.desde && l.timestamp < s.semana.hasta)),
    })),
    cantones: [...new Set(cantonDe.values())].map((canton) => ({ canton, ...cuenta(datos.lecturas.filter((l) => cantonDe.get(l.trampa.zona_id) === canton)) })),
    avisos: entradas.avisos,
  };
}
