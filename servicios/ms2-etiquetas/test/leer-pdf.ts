import jsQR from 'jsqr';
import { inflateSync } from 'node:zlib';
import { HOJA } from '../src/impresion/hoja';

const PX = 2; // píxeles por punto: 144 ppp, unos 5 por módulo del QR

/** Contenido de cada página, ya descomprimido. */
function paginas(pdf: Buffer): string[] {
  const texto = pdf.toString('latin1');
  return [...texto.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
    .map(([, datos]) => inflateSync(Buffer.from(datos, 'latin1')).toString('latin1'))
    .filter((c) => / re\b/.test(c));
}

export const contarPaginas = (pdf: Buffer): number => (pdf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length;

type Rect = [number, number, number, number];
const rectangulos = (contenido: string): Rect[] =>
  [...contenido.matchAll(/([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) re\b/g)].map((m) => m.slice(1, 5).map(Number) as Rect);

/** Texto de la página, sin los ajustes de separación entre letras. */
const textoDe = (contenido: string): string =>
  [...contenido.matchAll(/\[([^\]]*)\] TJ/g)]
    .map(([, t]) => Buffer.from([...t.matchAll(/<([0-9a-f]*)>/g)].map((m) => m[1]).join(''), 'hex').toString('latin1'))
    .join('\n');

/** Dibuja la celda y busca un QR, como haría una cámara. `null` si está vacía. */
function leerCelda(rects: Rect[], x0: number, y0: number): string | null {
  const [ancho, alto] = [Math.ceil(HOJA.celdaAncho * PX), Math.ceil(HOJA.celdaAlto * PX)];
  const imagen = new Uint8ClampedArray(ancho * alto * 4).fill(255);
  for (const [x, y, w, h] of rects) {
    for (let py = Math.max(0, Math.round((y - y0) * PX)); py < Math.min(alto, Math.round((y + h - y0) * PX)); py++) {
      for (let px = Math.max(0, Math.round((x - x0) * PX)); px < Math.min(ancho, Math.round((x + w - x0) * PX)); px++) {
        imagen.fill(0, (py * ancho + px) * 4, (py * ancho + px) * 4 + 3);
      }
    }
  }
  return jsQR(imagen, ancho, alto)?.data ?? null;
}

/** Por página: el texto, los QR leídos de izquierda a derecha y de arriba abajo, y sus rectángulos. */
export function leerPdf(pdf: Buffer) {
  return paginas(pdf).map((contenido) => {
    const rects = rectangulos(contenido);
    const qr: string[] = [];
    for (let f = 0; f < HOJA.filas; f++) {
      for (let c = 0; c < HOJA.columnas; c++) {
        const leido = leerCelda(rects, HOJA.margen + c * HOJA.celdaAncho, HOJA.margen + f * HOJA.celdaAlto);
        if (leido) qr.push(leido);
      }
    }
    return { texto: textoDe(contenido), qr, rects };
  });
}
