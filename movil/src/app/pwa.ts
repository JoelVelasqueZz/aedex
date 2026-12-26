import { EnvironmentProviders, Provider } from '@angular/core';

/** Nada en la APK ni en desarrollo; la compilación `web` cambia este archivo por `pwa.web.ts`. */
export const PROVEEDORES_WEB: (Provider | EnvironmentProviders)[] = [];
