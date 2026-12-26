import { EnvironmentProviders, Provider } from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';

/** La app publicada en el navegador abre sin señal. `sw.js` (en `pwa/`) envuelve al de Angular. */
export const PROVEEDORES_WEB: (Provider | EnvironmentProviders)[] = [
  provideServiceWorker('sw.js', { registrationStrategy: 'registerWhenStable:5000' }),
];
