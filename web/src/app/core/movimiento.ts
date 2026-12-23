/** ¿Se puede animar? No, si lo pide el sistema o «Reducir animaciones» en Ajustes. */
export const conMovimiento = (): boolean =>
  'animate' in document.documentElement && !document.documentElement.classList.contains('sin-animaciones') && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
