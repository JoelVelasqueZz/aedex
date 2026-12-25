import { InjectionToken } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { ErrorCode, GoogleSignIn } from '@capawesome/capacitor-google-sign-in';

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

/** Google en Android (Credential Manager). En el navegador se usa el botón de Google, no esto. */
export interface GoogleNativo {
  readonly disponible: boolean;
  /** El token de la cuenta elegida, o `null` si la persona canceló. */
  elegir(clientId: string, nonce: string): Promise<string | null>;
  /** Al cerrar sesión: que el teléfono olvide la cuenta elegida. */
  olvidar(): Promise<void>;
}

const MOTIVOS: Record<string, string> = {
  [ErrorCode.NoCredentialAvailable]: 'No hay ninguna cuenta de Google en este teléfono. Añádela en los ajustes o entra con tu correo.',
  [ErrorCode.ProviderConfigurationError]: 'Este teléfono no puede usar Google en este momento. Actualiza los servicios de Google o entra con tu correo.',
};

export const GOOGLE_NATIVO = new InjectionToken<GoogleNativo>('Google en Android', {
  providedIn: 'root',
  factory: () => ({
    disponible: Capacitor.isNativePlatform(),
    async elegir(clientId, nonce) {
      try {
        await GoogleSignIn.initialize({ clientId });
        return (await GoogleSignIn.signIn({ nonce })).idToken;
      } catch (e) {
        const codigo = (e as { code?: string }).code ?? '';
        if (codigo === ErrorCode.SignInCanceled) return null;
        throw new Error(MOTIVOS[codigo] ?? 'Google no pudo completar la entrada. Vuelve a intentarlo o entra con tu correo.');
      }
    },
    async olvidar() {
      if (Capacitor.isNativePlatform()) await GoogleSignIn.signOut().catch(() => undefined);
    },
  }),
});
