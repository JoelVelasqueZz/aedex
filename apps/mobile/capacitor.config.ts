import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ec.vectortrack.campo',
  appName: 'VectorTrack Campo',
  webDir: 'www',
  plugins: {
    // En Android las peticiones salen por la capa nativa: no hay CORS
    CapacitorHttp: { enabled: true },
  },
};

export default config;
