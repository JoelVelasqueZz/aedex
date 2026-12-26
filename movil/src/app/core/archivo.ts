import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { esIOS } from './plataforma-web';

export type ResultadoArchivo = 'compartido' | 'descargado';

/** Entrega un archivo de texto: en Android, por el menú de compartir; en el navegador, como descarga. */
export async function entregarTexto(nombre: string, contenido: string, tipo = 'application/json'): Promise<ResultadoArchivo> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({ path: nombre, data: contenido, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: nombre, files: [uri], dialogTitle: 'Guardar o compartir' });
    return 'compartido';
  }
  // En el iPhone, sobre todo en la app añadida a inicio, «descargar» no deja guardar el archivo
  const archivo = new File([contenido], nombre, { type: tipo });
  if (esIOS() && navigator.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ title: nombre, files: [archivo] });
      return 'compartido';
    } catch (e) {
      // Como en Android: cerrar la hoja sin elegir destino no guarda nada
      if ((e as DOMException).name === 'AbortError') throw new Error('Share canceled');
      // Sin un toque reciente Safari no deja compartir: se descarga
    }
  }
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(enlace.href);
  return 'descargado';
}

/** Quita la copia que Android necesitó para compartir un archivo. En el navegador no hay ninguna. */
export async function borrarTemporal(nombre: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await Filesystem.deleteFile({ path: nombre, directory: Directory.Cache }).catch(() => undefined);
}
