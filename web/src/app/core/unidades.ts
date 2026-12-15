/** Cómo se muestran distancias y áreas según Ajustes. Los datos y el CSV siguen en m y km². */
const numero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2 });

export const distancia = (metros: number, unidad: 'm' | 'km') =>
  unidad === 'km' ? `${numero.format(metros / 1000)} km` : `${Math.round(metros)} m`;

export const area = (km2: number, unidad: 'km2' | 'ha') => (unidad === 'ha' ? `${Math.round(km2 * 100)} ha` : `${numero.format(km2)} km²`);
