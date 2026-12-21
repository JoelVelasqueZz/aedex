import { ActionSheetController } from '@ionic/angular';
import { CANTONES, Canton, esCanton } from '../core/canton';

/** Lista de cantones en una hoja inferior. Devuelve el elegido, o nada si se cierra. Sin GPS. */
export async function pedirCanton(hoja: ActionSheetController, actual: Canton | null): Promise<Canton | undefined> {
  const h = await hoja.create({
    header: 'Elige tu cantón',
    buttons: [
      ...CANTONES.map((c) => ({ text: c, data: c, role: c === actual ? 'selected' : undefined })),
      { text: 'Cancelar', role: 'cancel' },
    ],
  });
  await h.present();
  const { data, role } = await h.onDidDismiss();
  return role !== 'cancel' && esCanton(data) ? data : undefined;
}
