/** Fotos de la carpeta datos-demo/fotos. Todas pasan por la misma limpieza que las de la API. */
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { limpiarFoto } from '../inspecciones/limpiar-foto';

const MAXIMO_BYTES = 5 * 1024 * 1024;

export interface Fotos {
  /** Las del usuario para ese prefijo; si no hay, el marcador de muestra. */
  de(prefijo: string, n: number): Buffer;
  avisos: string[];
}

export async function cargarFotos(carpeta: string): Promise<Fotos> {
  const avisos: string[] = [];
  const limpias = new Map<string, Buffer>();
  const nombres = (await readdir(carpeta)).filter((n) => /\.(jpe?g|png|webp)$/i.test(n)).sort();
  for (const nombre of nombres) {
    const ruta = join(carpeta, nombre);
    try {
      if ((await stat(ruta)).size > MAXIMO_BYTES) throw new Error('pesa más de 5 MB');
      limpias.set(nombre.toLowerCase(), await limpiarFoto(await readFile(ruta)));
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
  const listas = new Map<string, Buffer[]>();
  return {
    avisos,
    de(prefijo, n) {
      let lista = listas.get(prefijo);
      if (!lista) {
        lista = [...limpias].filter(([nombre]) => nombre.startsWith(`${prefijo}-`)).map(([, b]) => b);
        if (!lista.length) lista = [marcador(prefijo)];
        listas.set(prefijo, lista);
      }
      return lista[n % lista.length];
    },
  };
}
