// Aplica el tema antes del primer pintado (archivo aparte: la CSP no admite scripts en línea).
// Repite la regla de src/app/core/tema.ts.
(function () {
  var a = null;
  try {
    a = localStorage.getItem('vt-panel-tema');
  } catch (e) {}
  var oscuro = a === 'oscuro' || (a !== 'claro' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('oscuro', oscuro);
})();
