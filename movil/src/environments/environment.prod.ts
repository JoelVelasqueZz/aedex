// `npm run build`: la app instalada habla con el servidor publicado, siempre por HTTPS.
export const environment = {
  production: true,
  // Única URL a la que llama la app instalada (Android): el API gateway, detrás de Caddy.
  gateway: 'https://aedex.app',
};
