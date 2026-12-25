import { InjectionToken } from '@angular/core';

/** Lo que responde `POST /api/auth/google/inicio`. Sin credenciales en el servidor, `activo` es falso. */
export interface InicioGoogle {
  activo: boolean;
  clientId?: string;
  nonce?: string;
}

/** La parte de Google Identity Services que se usa. */
export interface GoogleId {
  initialize(opciones: { client_id: string; nonce: string; callback: (r: { credential?: string }) => void; ux_mode: 'popup'; auto_select: false }): void;
  renderButton(sitio: HTMLElement, opciones: Record<string, string | number>): void;
}

export const GIS_URL = 'https://accounts.google.com/gsi/client';

let cargado: Promise<GoogleId> | null = null;

/** Descarga el script de Google una sola vez, y solo si alguien lo pide. */
function descargar(): Promise<GoogleId> {
  cargado ??= new Promise<GoogleId>((listo, fallo) => {
    const script = document.createElement('script');
    script.src = GIS_URL;
    script.async = true;
    script.onload = () => {
      const id = (window as { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id;
      if (id) listo(id);
      else fallo(new Error('Google no respondió como se esperaba'));
    };
    script.onerror = () => {
      script.remove();
      cargado = null; // se podrá volver a intentar
      fallo(new Error('No se pudo cargar Google'));
    };
    document.head.append(script);
  });
  return cargado;
}

export const CARGAR_GOOGLE = new InjectionToken<() => Promise<GoogleId>>('cargar Google', {
  providedIn: 'root',
  factory: () => descargar,
});

/** El correo que va en el token de Google, solo para mostrarlo: quien lo comprueba es el servidor. */
export function correoDe(googleToken: string): string {
  try {
    const binario = atob(googleToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
    const datos = JSON.parse(new TextDecoder().decode(Uint8Array.from(binario, (c) => c.charCodeAt(0))));
    return String(datos.email ?? '');
  } catch {
    return '';
  }
}
