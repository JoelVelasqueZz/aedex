// Delante del service worker de Angular: lo que es del servidor (/api) o de otro sitio no pasa por él.
// Así, sin red, la app recibe un error de conexión de verdad y no un 504 inventado.
self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) evento.stopImmediatePropagation();
});
importScripts('./ngsw-worker.js');
