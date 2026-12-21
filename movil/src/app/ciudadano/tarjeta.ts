import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { inicioDeSemana } from './patio';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export interface TextosTarjeta {
  titulo: string;
  semana: string;
  avance: string;
  pie: string;
}

/**
 * Lo único que dice la tarjeta para compartir: que se revisó el patio y cuándo. Ni la ubicación,
 * ni el nombre, ni el cantón: es una imagen que puede ir a un grupo de mensajes.
 */
export function textosTarjeta(hechos: number, total: number, hoy: Date): TextosTarjeta {
  const inicio = inicioDeSemana(hoy);
  return {
    titulo: hechos >= total ? 'Revisé mi patio esta semana' : 'Estoy revisando mi patio',
    semana: `Semana del ${inicio.getDate()} de ${MESES[inicio.getMonth()]}`,
    avance: `${hechos} de ${total} revisiones hechas`,
    pie: 'AEDEX · Vigilancia del dengue en El Oro',
  };
}

/** Lo mínimo del lienzo que se usa: así se puede comprobar qué se dibuja sin un navegador. */
export interface Lienzo {
  fillStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  textAlign: CanvasTextAlign;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(texto: string, x: number, y: number): void;
}

export interface ColoresTarjeta {
  fondo: string;
  texto: string;
  acento: string;
  suave: string;
}

export const ANCHO = 1080;
export const ALTO = 1080;

export function dibujarTarjeta(c: Lienzo, t: TextosTarjeta, colores: ColoresTarjeta): void {
  c.fillStyle = colores.fondo;
  c.fillRect(0, 0, ANCHO, ALTO);
  c.fillStyle = colores.acento;
  c.fillRect(0, 0, ANCHO, 28);
  c.textAlign = 'center';
  c.fillStyle = colores.texto;
  c.font = '700 84px sans-serif';
  c.fillText(t.titulo, ANCHO / 2, 460);
  c.fillStyle = colores.acento;
  c.font = '600 52px sans-serif';
  c.fillText(t.avance, ANCHO / 2, 560);
  c.fillStyle = colores.suave;
  c.font = '400 44px sans-serif';
  c.fillText(t.semana, ANCHO / 2, 640);
  c.font = '600 40px sans-serif';
  c.fillText(t.pie, ANCHO / 2, ALTO - 96);
}

const color = (nombre: string, respaldo: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() || respaldo;

/** La imagen en PNG, con los colores del tema de la app. */
export async function imagenTarjeta(t: TextosTarjeta): Promise<Blob> {
  const lienzo = document.createElement('canvas');
  lienzo.width = ANCHO;
  lienzo.height = ALTO;
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('Este equipo no puede crear la imagen');
  dibujarTarjeta(ctx, t, {
    fondo: color('--superficie', 'white'),
    texto: color('--titulo', 'black'),
    acento: color('--acento-texto', 'teal'),
    suave: color('--suave', 'gray'),
  });
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo crear la imagen'))), 'image/png'));
}

const aBase64 = (b: Blob): Promise<string> =>
  new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onerror = () => mal(lector.error);
    lector.onload = () => ok(String(lector.result).split(',')[1] ?? '');
    lector.readAsDataURL(b);
  });

export type ResultadoCompartir = 'compartida' | 'descargada';

/** Menú del sistema en Android; en el navegador, compartir si se puede y, si no, descargar. */
export async function compartirTarjeta(imagen: Blob, t: TextosTarjeta): Promise<ResultadoCompartir> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({ path: 'aedex-patio.png', data: await aBase64(imagen), directory: Directory.Cache });
    await Share.share({ title: t.titulo, files: [uri], dialogTitle: 'Compartir' });
    return 'compartida';
  }
  const archivo = new File([imagen], 'aedex-patio.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [archivo] })) {
    await navigator.share({ files: [archivo], title: t.titulo });
    return 'compartida';
  }
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(imagen);
  enlace.download = 'aedex-patio.png';
  enlace.click();
  URL.revokeObjectURL(enlace.href);
  return 'descargada';
}
