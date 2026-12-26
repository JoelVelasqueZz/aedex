import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouteReuseStrategy, provideRouter, withComponentInputBinding } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';
import { Capacitor } from '@capacitor/core';
import { defineCustomElements } from '@ionic/pwa-elements/loader';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { PROVEEDORES_WEB } from './app/pwa';
import { capturarVuelta } from './app/core/google-redireccion';
import { Ajustes } from './app/core/ajustes';
import { Avisos } from './app/core/avisos';
import { Bienvenida } from './app/core/bienvenida';
import { ConfigMovilServicio } from './app/core/config-movil';
import { Frescura } from './app/core/frescura';
import { Demo } from './app/core/demo/demo';
import { Preferencias } from './app/core/preferencias';
import { demoInterceptor } from './app/core/demo/demo.interceptor';
import { sesionInterceptor } from './app/core/interceptor';
import { Sesion } from './app/core/sesion';
import { Simulado } from './app/core/simulado';
import { Tema } from './app/core/tema';
import { CANALES_LECTURA, CanalNfc, CanalQr } from './app/etiquetas/canales';

// Antes de que el router mire la URL: la vuelta de Google trae el token en ella
if (!Capacitor.isNativePlatform()) capturarVuelta();

// En el navegador, la cámara de @capacitor/camera necesita estos elementos
if (!Capacitor.isNativePlatform()) void defineCustomElements(window);

bootstrapApplication(AppComponent, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    // El script de index.html ya decidió si hay animaciones; Tema lo sigue después
    // Siempre el aspecto de Android, también en iPhone: es la misma app que la APK
    provideIonicAngular({ mode: 'md', animated: !document.documentElement.classList.contains('vt-sin-movimiento') }),
    ...PROVEEDORES_WEB,
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([demoInterceptor, sesionInterceptor])),
    // Canales de lectura, en el orden en que se ofrecen
    { provide: CANALES_LECTURA, useClass: CanalNfc, multi: true },
    { provide: CANALES_LECTURA, useClass: CanalQr, multi: true },
    // La sesión y el modo demostración se leen antes de que actúen los guards
    provideAppInitializer(() => inject(Ajustes).cargar()),
    provideAppInitializer(() => void inject(Tema)),
    provideAppInitializer(() => inject(Preferencias).cargar()),
    provideAppInitializer(() => inject(Demo).cargar()),
    provideAppInitializer(() => inject(Simulado).cargar()),
    provideAppInitializer(() => inject(ConfigMovilServicio).cargar()),
    provideAppInitializer(() => inject(Bienvenida).cargar()),
    provideAppInitializer(() => inject(Avisos).cargar()),
    provideAppInitializer(() => inject(Frescura).cargar()),
    provideAppInitializer(() => inject(Sesion).cargar()),
  ],
});
