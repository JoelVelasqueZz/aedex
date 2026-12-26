/** Lo que cambia según el navegador. En la APK no se usa. */
export function esIOS(n: Navigator = navigator): boolean {
  // El iPad se presenta como un Mac: lo delata que tiene pantalla táctil
  return /iPhone|iPad|iPod/.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1);
}

/** Abierta desde la pantalla de inicio, sin la barra del navegador. */
export function instalada(v: Window = window): boolean {
  return (v.navigator as Navigator & { standalone?: boolean }).standalone === true || !!v.matchMedia?.('(display-mode: standalone)').matches;
}
