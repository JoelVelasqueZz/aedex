const URL_ETIQUETA =
  /^https?:\/\/[^\s?#]+\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\?s=([A-Za-z0-9_-]{1,64})$/i;

/** Formato anterior: la base terminaba en /t. Su firma ya no vale, así que se avisa al leer. */
const URL_ANTERIOR = /\/t\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\?s=/i;

export const MENSAJE_FORMATO_ANTERIOR =
  'Este código QR es de un formato anterior y ya no sirve. Imprima el QR nuevo de esta etiqueta.';

export function esFormatoAnterior(texto: string): boolean {
  return URL_ANTERIOR.test(texto.trim());
}

/** La URL grabada en el NFC y en el QR es BASE/{uuid}?s={firma}. */
export function parsearUrlEtiqueta(texto: string): { objetoId: string; firma: string } | null {
  if (esFormatoAnterior(texto)) return null;
  const m = URL_ETIQUETA.exec(texto.trim());
  return m ? { objetoId: m[1].toLowerCase(), firma: m[2] } : null;
}
