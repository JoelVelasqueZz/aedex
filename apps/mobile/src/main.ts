import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouteReuseStrategy, provideRouter, withComponentInputBinding } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';
import { Capacitor } from '@capacitor/core';
import { defineCustomElements } from '@ionic/pwa-elements/loader';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { sesionInterceptor } from './app/core/interceptor';
import { Sesion } from './app/core/sesion';
import { CANALES_LECTURA, CanalNfc, CanalQr } from './app/etiquetas/canales';

// En el navegador, la cámara de @capacitor/camera necesita estos elementos
if (!Capacitor.isNativePlatform()) void defineCustomElements(window);

bootstrapApplication(AppComponent, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([sesionInterceptor])),
    // La sesión guardada se lee antes de que actúen los guards
    // Canales de lectura, en el orden en que se ofrecen
    { provide: CANALES_LECTURA, useClass: CanalNfc, multi: true },
    { provide: CANALES_LECTURA, useClass: CanalQr, multi: true },
    provideAppInitializer(() => inject(Sesion).cargar()),
  ],
});
