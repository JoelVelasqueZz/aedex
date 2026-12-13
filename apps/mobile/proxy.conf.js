// Proxy del servidor de desarrollo: evita CORS (auth-service no lo configura).
// En Docker, API_HOST=host.docker.internal; con Node local basta localhost.
const host = process.env.API_HOST || 'localhost';

// Las cookies de localhost se comparten entre puertos, así que el navegador manda
// aquí las de cualquier otro proyecto y Tomcat rechaza con 400 las cabeceras de
// más de 8 KB. Las APIs usan token Bearer: las cookies no se reenvían.
const servicio = (puerto) => ({
  target: `http://${host}:${puerto}`,
  configure: (proxy) => proxy.on('proxyReq', (peticion) => peticion.removeHeader('cookie')),
});

module.exports = {
  '/api/auth': servicio(8081),
  '/api/inspecciones': servicio(8083),
  '/api/trampas': servicio(8083),
  '/api/zonas': servicio(8082),
};
