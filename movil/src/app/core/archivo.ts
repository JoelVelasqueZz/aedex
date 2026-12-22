import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export type ResultadoArchivo = 'compartido' | 'descargado';

/** Entrega un archivo de texto: en Android, por el menú de compartir; en el navegador, como descarga. */
export async function entregarTexto(nombre: string, contenido: string, tipo = 'application/json'): Promise<ResultadoArchivo> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({ path: nombre, data: contenido, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: nombre, files: [uri], dialogTitle: 'Guardar o compartir' });
    return 'compartido';
  }
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(enlace.href);
  return 'descargado';
}
