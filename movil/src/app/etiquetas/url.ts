const URL_ETIQUETA =
  /^https?:\/\/[^\s?#]+\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\?s=([A-Za-z0-9_-]{1,64})$/i;

/** La URL grabada en el NFC y en el QR es BASE/{uuid}?s={firma}. */
export function parsearUrlEtiqueta(texto: string): { objetoId: string; firma: string } | null {
  const m = URL_ETIQUETA.exec(texto.trim());
  return m ? { objetoId: m[1].toLowerCase(), firma: m[2] } : null;
}
