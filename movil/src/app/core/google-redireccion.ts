import { Injectable, inject } from '@angular/core';
import { esIOS, instalada } from './plataforma-web';
import { VersionWeb } from './version-web';

/**
 * Google en la app añadida a la pantalla de inicio del iPhone: la ventana emergente de su botón no
 * devuelve el resultado, así que se va a la página de Google y se vuelve a `/google`. Si en un iPhone
 * real tampoco funciona, poner en `false`: el botón se cambia por la explicación.
 */
export const REDIRECCION_PERMITIDA = true;

const URL_GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth';
const CLAVE = 'vt-google';
/** Lo que dura el `nonce` del servidor. */
const VIGENCIA_MS = 30 * 60_000;

/** Con qué se volvió de Google. */
export interface Vuelta {
  token?: string;
  motivo?: string;
}

const SIN_CONTEXTO =
  'Google volvió por fuera de la app y no se pudo terminar aquí. Entra con tu correo, o abre AEDEX en Safari para usar Google.';
const NO_COMPLETADA = 'Google no completó la entrada. Vuelve a intentarlo o entra con tu correo.';

let vuelta: Vuelta | null = null;

/**
 * Se llama antes de que arranque Angular. El token viene en el fragmento de la URL: se saca de la
 * barra al momento y solo queda en memoria.
 */
export function capturarVuelta(ventana: Window = window): void {
  const { pathname, hash } = ventana.location;
  if (pathname !== '/google') return;
  const datos = new URLSearchParams(hash.slice(1));
  ventana.history.replaceState(null, '', '/login');
  let pedido: { estado?: string; cuando?: number } = {};
  try {
    pedido = JSON.parse(ventana.localStorage.getItem(CLAVE) ?? '{}') ?? {};
    ventana.localStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento es como si no hubiera contexto
  }
  if (!hash) return;
  const propia = !!pedido.estado && datos.get('state') === pedido.estado && Date.now() - (pedido.cuando ?? 0) < VIGENCIA_MS;
  if (!propia) vuelta = { motivo: SIN_CONTEXTO };
  else if (datos.get('error') === 'access_denied') vuelta = null;
  else vuelta = datos.get('id_token') ? { token: datos.get('id_token')! } : { motivo: NO_COMPLETADA };
}

/** Una sola vez. */
export function tomarVuelta(): Vuelta | null {
  const v = vuelta;
  vuelta = null;
  return v;
}

@Injectable({ providedIn: 'root' })
export class RedireccionGoogle {
  /** La app publicada, en un iPhone, abierta desde la pantalla de inicio. */
  aplica = inject(VersionWeb).activa && esIOS() && instalada();
  permitida = REDIRECCION_PERMITIDA;
  /** Se puede cambiar en las pruebas. */
  salirA = (url: string): void => window.location.assign(url);

  ir(clientId: string, nonce: string): void {
    const estado = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(CLAVE, JSON.stringify({ estado, cuando: Date.now() }));
    const p = new URLSearchParams({
      client_id: clientId,
      redirect_uri: `${window.location.origin}/google`,
      response_type: 'id_token',
      scope: 'openid email profile',
      nonce,
      state: estado,
      prompt: 'select_account',
    });
    this.salirA(`${URL_GOOGLE}?${p}`);
  }
}
