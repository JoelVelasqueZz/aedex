// Dibuja la marca de AEDEX: la loma (que también es una A) con sus curvas de nivel y el agua.
// Es la única fuente de los iconos del panel y de la app; ver README.md.
export const FONDO = '#08233a';
const LOMA = 'M3.6 27.2C8 21.4 9.4 5 15.7 5c6.4 0 6.9 14.6 12.7 22.2';
const FINA = 'M19.6 4.3c4.5 2.5 5 10.6 9 16.4';
const AGUA = 'M10.6 20.9c1.9-1.7 3.6-1.7 5.4 0s3.6 1.7 5.6 0';

/** Solo el dibujo, en una caja de 32 × 32. `curvas` añade la ladera por detrás. */
export const signo = ({ linea = '#f3f8fb', oro = '#e9b44c', grosor = 3, curvas = false } = {}) => `
  <g fill="none" stroke-linecap="round">
    ${curvas ? [[1.28, 0.2], [1.6, 0.13], [2, 0.09], [2.5, 0.06]].map(([k, o]) => `<path d="${LOMA}" transform="translate(16 27.2) scale(${k}) translate(-16 -27.2)" stroke="${linea}" stroke-opacity="${o}" stroke-width="${1.1 / k}"/>`).join('') : ''}
    <path d="${LOMA}" stroke="${linea}" stroke-width="${grosor}"/>
    <path d="${FINA}" stroke="${linea}" stroke-opacity=".6" stroke-width="${grosor / 2}"/>
    <path d="${AGUA}" stroke="${oro}" stroke-width="${grosor * 0.93}"/>
  </g>`;

const degradado = `<defs><linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#1a5f93"/><stop offset=".55" stop-color="#0b3355"/><stop offset="1" stop-color="#061a2c"/></linearGradient></defs>`;

/** Icono cuadrado: `radio` de las esquinas y `escala` del signo sobre un lienzo de 64. */
export const icono = ({ radio = 14, escala = 1.36, curvas = true, fondo = true } = {}) => {
  const e = (64 - 32 * escala) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${fondo ? `${degradado}<rect width="64" height="64" rx="${radio}" fill="url(#g)"/><clipPath id="c"><rect width="64" height="64" rx="${radio}"/></clipPath>` : ''}<g${fondo ? ' clip-path="url(#c)"' : ''}><g transform="translate(${e} ${e - 0.4}) scale(${escala})">${signo({ curvas: curvas && fondo })}</g></g></svg>`.replace(/\n\s*/g, '');
};
