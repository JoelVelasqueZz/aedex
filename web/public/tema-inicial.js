// Aplica la apariencia antes del primer pintado (archivo aparte: la CSP no admite scripts en línea).
// Repite las reglas de src/app/core/tema.ts y preferencias.ts.
(function () {
  var a = null;
  var p = {};
  try {
    a = localStorage.getItem('vt-panel-tema');
    p = JSON.parse(localStorage.getItem('vt-panel-preferencias')) || {};
  } catch (e) {}
  var oscuro = a === 'oscuro' || (a !== 'claro' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var clases = document.documentElement.classList;
  clases.toggle('oscuro', oscuro);
  clases.toggle('texto-grande', p.texto === 'grande');
  clases.toggle('compacta', p.densidad === 'compacta');
  clases.toggle('sin-animaciones', p.sinAnimaciones === true);
})();
