// Proxy de `ng serve`: el panel llama a /api en su propio origen (sin CORS) y aquí va al gateway.
// En producción hace lo mismo nginx (nginx.conf.template).
const gateway = process.env.API_GATEWAY || 'http://127.0.0.1:8080';

module.exports = {
  '/api': {
    target: gateway,
    // Las cookies de localhost se comparten entre puertos y pueden pasar de 8 KB; la API usa token Bearer.
    configure: (proxy) => proxy.on('proxyReq', (peticion) => peticion.removeHeader('cookie')),
  },
};
