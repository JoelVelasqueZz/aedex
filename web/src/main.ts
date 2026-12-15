import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { inject, provideAppInitializer, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { App } from './app/app';
import { rutas } from './app/app.routes';
import { Config } from './app/core/config';
import { sesionInterceptor } from './app/core/interceptor';
import { Tema } from './app/core/tema';

bootstrapApplication(App, {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter(rutas, withComponentInputBinding()),
    provideHttpClient(withInterceptors([sesionInterceptor])),
    provideAppInitializer(() => inject(Config).cargar()),
    provideAppInitializer(() => void inject(Tema)),
  ],
}).catch((e) => console.error(e));
