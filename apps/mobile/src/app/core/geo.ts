export interface Posicion {
  lat: number;
  lng: number;
}

/** Distancia en metros (haversine). Solo orientativa: la geocerca la decide el servidor. */
export function distanciaMetros(a: Posicion, b: Posicion): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
