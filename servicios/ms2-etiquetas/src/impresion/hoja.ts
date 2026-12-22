import PDFDocument from 'pdfkit';
import * as QRCode from 'qrcode';

export interface Etiqueta {
  nombre: string;
  url: string;
}

const mm = (n: number) => (n * 72) / 25.4;
const [ANCHO, ALTO] = [mm(210), mm(297)]; // A4
const MARGEN = mm(10);
const COLUMNAS = 3;
const FILAS = 4;

/** Medidas en puntos (1/72 de pulgada). */
export const HOJA = {
  margen: MARGEN,
  columnas: COLUMNAS,
  filas: FILAS,
  celdaAncho: (ANCHO - 2 * MARGEN) / COLUMNAS,
  celdaAlto: (ALTO - 2 * MARGEN) / FILAS,
};

const LADO_QR = mm(40);
const RELLENO = mm(2.8);
const ALTO_CABECERA = mm(6);
/** Un QR necesita alrededor un margen blanco de 4 módulos. */
const MODULOS_LIBRES = 4;
/** Letra de ancho fijo: la dirección se puede tener que copiar a mano y distingue l, I, 0 y O. */
const LETRA_DIRECCION = 6.5;
const ANCHO_LETRA = 0.6 * LETRA_DIRECCION;

/** Hojas A4 con 12 etiquetas cada una, para imprimir al 100 % y recortar. */
export function hojaQr(etiquetas: Etiqueta[], pie: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false, info: { Title: 'Etiquetas QR de AEDEX' } });
  const partes: Buffer[] = [];
  const listo = new Promise<Buffer>((resolver, rechazar) => {
    doc.on('data', (b: Buffer) => partes.push(b));
    doc.on('end', () => resolver(Buffer.concat(partes)));
    doc.on('error', rechazar);
  });

  const porHoja = COLUMNAS * FILAS;
  const hojas = Math.ceil(etiquetas.length / porHoja);
  for (let h = 0; h < hojas; h++) {
    doc.addPage();
    const enEsta = etiquetas.slice(h * porHoja, (h + 1) * porHoja);
    enEsta.forEach((e, i) => {
      const x = MARGEN + (i % COLUMNAS) * HOJA.celdaAncho;
      const y = MARGEN + Math.floor(i / COLUMNAS) * HOJA.celdaAlto;
      const ultimaDeFila = i % COLUMNAS === COLUMNAS - 1 || i === enEsta.length - 1;
      lineasDeCorte(doc, x, y, ultimaDeFila, i + COLUMNAS >= enEsta.length);
      dibujar(doc, e, x, y);
    });
    const cola = `Imprimir al 100 % · Hoja ${h + 1} de ${hojas}`;
    doc.fillColor('#444').font('Helvetica').fontSize(7);
    const libre = ANCHO - 2 * MARGEN - doc.widthOfString(` · ${cola}`);
    const texto = [recortar(doc, pie, libre), cola].filter(Boolean).join(' · ');
    doc.text(texto, MARGEN, ALTO - mm(7.5), { lineBreak: false });
  }
  doc.end();
  return listo;
}

function dibujar(doc: PDFKit.PDFDocument, e: Etiqueta, x: number, y: number): void {
  const ancho = HOJA.celdaAncho - 2 * RELLENO;
  const izquierda = x + RELLENO;
  const base = y + RELLENO + ALTO_CABECERA; // línea sobre la que se apoya la cabecera

  doc.fillColor('#000').font('Helvetica-Bold').fontSize(8);
  const marca = doc.widthOfString('AEDEX');
  doc.text('AEDEX', izquierda, base, { lineBreak: false, baseline: 'alphabetic' });

  // El código es lo que se lee de lejos: tan grande como quepa
  const libre = ancho - marca - mm(3);
  let letra = 17;
  doc.fontSize(letra);
  while (letra > 8 && doc.widthOfString(e.nombre) > libre) doc.fontSize(--letra);
  const codigo = recortar(doc, e.nombre, libre);
  doc.text(codigo, izquierda + ancho - doc.widthOfString(codigo), base, { lineBreak: false, baseline: 'alphabetic' });

  const { data, size } = QRCode.create(e.url, { errorCorrectionLevel: 'M' }).modules;
  const modulo = LADO_QR / size;
  const xQr = x + (HOJA.celdaAncho - LADO_QR) / 2;
  const yQr = base + MODULOS_LIBRES * modulo;
  for (let f = 0; f < size; f++) {
    for (let c = 0; c < size; c++) {
      if (!data[f * size + c]) continue;
      const desde = c;
      while (c + 1 < size && data[f * size + c + 1]) c++;
      doc.rect(xQr + desde * modulo, yQr + f * modulo, (c - desde + 1) * modulo, modulo);
    }
  }
  doc.fill('#000');

  doc.font('Courier').fontSize(LETRA_DIRECCION);
  const porLinea = Math.floor(ancho / ANCHO_LETRA);
  const yDireccion = yQr + LADO_QR + MODULOS_LIBRES * modulo;
  for (let i = 0; i * porLinea < e.url.length; i++) {
    const linea = e.url.slice(i * porLinea, (i + 1) * porLinea);
    doc.text(linea, izquierda, yDireccion + i * LETRA_DIRECCION * 1.2, { lineBreak: false });
  }
}

/** Cada línea se traza una sola vez, aunque la compartan dos etiquetas. */
function lineasDeCorte(doc: PDFKit.PDFDocument, x: number, y: number, derecha: boolean, abajo: boolean): void {
  const [x2, y2] = [x + HOJA.celdaAncho, y + HOJA.celdaAlto];
  doc.moveTo(x, y).lineTo(x2, y).moveTo(x, y).lineTo(x, y2);
  if (derecha) doc.moveTo(x2, y).lineTo(x2, y2);
  if (abajo) doc.moveTo(x, y2).lineTo(x2, y2);
  doc.lineWidth(0.4).dash(3, { space: 3 }).stroke('#999').undash();
}

function recortar(doc: PDFKit.PDFDocument, texto: string, ancho: number): string {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  if (doc.widthOfString(limpio) <= ancho) return limpio;
  let n = limpio.length;
  while (n > 0 && doc.widthOfString(`${limpio.slice(0, n)}…`) > ancho) n--;
  return `${limpio.slice(0, n).trimEnd()}…`;
}
