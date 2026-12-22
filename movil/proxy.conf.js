// Proxy del servidor de desarrollo: la app solo habla con el API gateway (puerto 8080), como en
// Android. En Docker, API_HOST=host.docker.internal; con Node local basta localhost.
// Otro destino: API_GATEWAY=http://host:puerto.
const host = process.env.API_HOST || 'localhost';
const gateway = process.env.API_GATEWAY || `http://${host}:8080`;

// Las cookies de localhost se comparten entre puertos, así que el navegador manda
// aquí las de cualquier otro proyecto y Tomcat rechaza con 400 las cabeceras de
// más de 8 KB. Las APIs usan token Bearer: las cookies no se reenvían.
module.exports = {
  '/api': {
    target: gateway,
    configure: (proxy) => proxy.on('proxyReq', (peticion) => peticion.removeHeader('cookie')),
  },
};
