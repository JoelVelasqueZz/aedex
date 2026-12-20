import { Manifiesto } from '../src/demo/generador';
import { BARRIOS } from '../src/geolab/datos';
import { Anillo } from '../src/geolab/modelo';
import { FIRMA_BUENA } from './tag-falso';

/** Como el que entrega tag-service: mismas zonas y tamaños que su catálogo. */
const OTRAS: [id: string, canton: string, trampas: number][] = [
  ['sim-huaquillas-este', 'Huaquillas', 5], ['sim-huaquillas-oeste', 'Huaquillas', 5],
  ['sim-santa-rosa-norte', 'Santa Rosa', 5], ['sim-santa-rosa-sur', 'Santa Rosa', 5],
  ['sim-pasaje-norte', 'Pasaje', 5], ['sim-pasaje-sur', 'Pasaje', 5],
  ['sim-el-guabo', 'El Guabo', 6], ['sim-arenillas', 'Arenillas', 6],
  ['sim-pinas', 'Piñas', 4], ['sim-portovelo', 'Portovelo', 4], ['sim-zaruma', 'Zaruma', 4],
  ['sim-balsas', 'Balsas', 2], ['sim-marcabeli', 'Marcabelí', 2],
];
const MACHALA: [slug: string, trampas: number][] = [
  ['centro', 6], ['la-providencia', 5], ['las-brisas', 5], ['el-bosque', 5], ['puerto-bolivar', 4],
];

const cuadrado = (lng: number, lat: number): Anillo => {
  const v = (n: number) => Math.round(n * 1e6) / 1e6;
  return [[v(lng - 0.004), v(lat - 0.004)], [v(lng + 0.004), v(lat - 0.004)], [v(lng + 0.004), v(lat + 0.004)],
    [v(lng - 0.004), v(lat + 0.004)], [v(lng - 0.004), v(lat - 0.004)]];
};

export function manifiestoDePrueba(): Manifiesto {
  const zonas = [
    ...MACHALA.map(([slug, n], i) => ({
      id: `sim-machala-${slug}`, canton: 'Machala', nombre: BARRIOS[i].nombre, anillo: BARRIOS[i].anillo, n,
    })),
    ...OTRAS.map(([id, canton, n], i) => ({
      id, canton, nombre: `${canton} ${i} (simulado)`, anillo: cuadrado(-80.3 + i * 0.05, -3.5), n,
    })),
  ];
  const trampas = zonas.flatMap((z, i) => {
    const xs = z.anillo.slice(0, -1).map(([x]) => x);
    const ys = z.anillo.slice(0, -1).map(([, y]) => y);
    const media = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
    return Array.from({ length: z.n }, (_, j) => ({
      objeto_id: `00000000-0000-4000-a${String(i).padStart(3, '0')}-${String(j).padStart(12, '0')}`,
      nombre: `SIM-${z.id.slice(4).toUpperCase()}-${j + 1}`,
      firma: FIRMA_BUENA,
      zona_id: z.id,
      lng: Math.round((media(xs) + (j - z.n / 2) * 0.0006) * 1e6) / 1e6,
      lat: Math.round(media(ys) * 1e6) / 1e6,
      actualizado_en: '2026-10-01T10:00:00.000Z',
    }));
  });
  return {
    lote: 'datos-demo',
    zonas: zonas.map(({ id, canton, nombre, anillo }) => ({ id, canton, nombre, geom: { type: 'Polygon', coordinates: [anillo] } })),
    trampas,
  };
}
