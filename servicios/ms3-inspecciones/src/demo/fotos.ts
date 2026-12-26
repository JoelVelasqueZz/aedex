/** Fotos de la carpeta datos-demo/fotos. Todas pasan por la misma limpieza que las de la API. */
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { limpiarFoto } from '../inspecciones/limpiar-foto';
import { FOTOS_DE_OVITRAMPA, FOTOS_POR_TIPO } from './generador';

/** El original puede pesar más que lo que admite la API (5 MB): lo que se guarda es una copia reducida. */
const MAXIMO_BYTES = 20 * 1024 * 1024;
const LADO_MAYOR = 1600;
/** Nombre corto con el que también se aceptan: llanta-1.jpeg además de reporte-llanta-01.jpg. */
const CORTOS: Record<string, string> = {
  'inspeccion-ovitrampa': 'ovitrampa',
  'reporte-llanta': 'llanta',
  'reporte-tanque': 'tanque',
  'reporte-recipiente': 'recipiente',
  'reporte-maceta-o-florero': 'maceta',
  'reporte-botella-o-lata': 'botella',
  'reporte-canaleta': 'canaleta',
};

export interface Fotos {
  /** Las del usuario para ese prefijo; si no hay, el marcador de muestra. */
  de(prefijo: string, n: number): Buffer;
  avisos: string[];
  /** Lo que falta para no usar ningún marcador, por ejemplo «ovitrampa: hay 1 de 4». */
  faltan: string[];
}

export async function cargarFotos(carpeta: string): Promise<Fotos> {
  const avisos: string[] = [];
  const limpias = new Map<string, Buffer>();
  const nombres = (await readdir(carpeta)).filter((n) => /\.(jpe?g|png|webp)$/i.test(n)).sort();
  for (const nombre of nombres) {
    const ruta = join(carpeta, nombre);
    try {
      if ((await stat(ruta)).size > MAXIMO_BYTES) throw new Error('pesa más de 20 MB');
      const limpia = await limpiarFoto(await readFile(ruta));
      limpias.set(nombre.toLowerCase(), await sharp(limpia)
        .resize({ width: LADO_MAYOR, height: LADO_MAYOR, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer());
    } catch (e) {
      avisos.push(`Foto descartada: ${nombre} (${(e as Error).message})`);
    }
  }
  const marcador = (prefijo: string) => {
    const nombre = `marcador-${prefijo.startsWith('reporte') ? 'reporte' : prefijo}.jpg`;
    const bytes = limpias.get(nombre);
    if (!bytes) throw new Error(`Falta el marcador ${nombre} en la carpeta de fotos`);
    return bytes;
  };
  const propias = (prefijo: string) =>
    [...limpias].filter(([n]) => n.startsWith(`${prefijo}-`) || n.startsWith(`${CORTOS[prefijo]}-`)).map(([, b]) => b);
  const faltan = Object.entries(CORTOS).flatMap(([prefijo, corto]) => {
    const [hay, hacen] = [propias(prefijo).length, corto === 'ovitrampa' ? FOTOS_DE_OVITRAMPA.length : FOTOS_POR_TIPO];
    return hay < hacen ? [`${corto}: hay ${hay} de ${hacen}`] : [];
  });
  return {
    avisos,
    faltan,
    de(prefijo, n) {
      const lista = propias(prefijo);
      return lista.length ? lista[n % lista.length] : marcador(prefijo);
    },
  };
}
