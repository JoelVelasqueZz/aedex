export const METRICAS = [
  { id: 'focos_por_km2', nombre: 'Focos por km²', unidad: 'focos/km²', entera: false },
  { id: 'huevos', nombre: 'Huevos totales', unidad: 'huevos', entera: true },
  { id: 'ovitrampas_con_focos', nombre: 'Ovitrampas con focos', unidad: 'ovitrampas', entera: true },
] as const;
export type Metrica = (typeof METRICAS)[number];

export interface Clase {
  /** Valor más alto que entra en la clase. */
  hasta: number;
  etiqueta: string;
}

const numero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2, useGrouping: false });
export const formatear = (n: number) => numero.format(n);

/** Hasta cuatro intervalos iguales entre 0 y el máximo. */
export function clases(valores: number[], { entera }: Metrica): Clase[] {
  const max = Math.max(0, ...valores);
  if (max === 0) return [{ hasta: 0, etiqueta: '0' }];
  const paso = entera ? Math.ceil(max / 4) : max / 4;
  const cortes: number[] = [];
  for (let i = 1; i <= 4; i++) {
    const hasta = i === 4 ? max : Math.min(max, paso * i);
    cortes.push(hasta);
    if (hasta >= max) break;
  }
  // La unidad va aparte, una sola vez. Cada tramo incluye su límite superior.
  return cortes.map((hasta, i) => {
    const previo = i ? cortes[i - 1] : 0;
    const desde = i && entera ? previo + 1 : previo;
    return { hasta, etiqueta: i && desde === hasta ? formatear(hasta) : `${formatear(desde)}–${formatear(hasta)}` };
  });
}

export const claseDe = (valor: number, c: Clase[]) => {
  const i = c.findIndex((x) => valor <= x.hasta);
  return i < 0 ? c.length - 1 : i;
};
