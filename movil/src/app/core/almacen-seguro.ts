import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';

/**
 * Almacén de secretos (el token de sesión). En Android usa el Keystore del sistema; en el
 * navegador, el almacenamiento local (solo desarrollo). Si el almacén falla, `leer` devuelve
 * null y `guardar` lanza: quien llama decide, sin perder la cola de inspecciones.
 */
export const almacenSeguro = {
  async leer(clave: string): Promise<string | null> {
    try {
      return (await SecureStoragePlugin.get({ key: clave })).value ?? null;
    } catch {
      return null; // el plugin rechaza cuando la clave no existe
    }
  },
  async guardar(clave: string, valor: string): Promise<void> {
    await SecureStoragePlugin.set({ key: clave, value: valor });
  },
  async borrar(clave: string): Promise<void> {
    try {
      await SecureStoragePlugin.remove({ key: clave });
    } catch {
      // ya no estaba
    }
  },
};
