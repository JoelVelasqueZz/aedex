import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { inject, provideAppInitializer, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withViewTransitions } from '@angular/router';
import { App } from './app/app';
import { rutas } from './app/app.routes';
import { Config } from './app/core/config';
import { sesionInterceptor } from './app/core/interceptor';
import { Sesion } from './app/core/sesion';
import { Simulado } from './app/core/simulado';
import { Tema } from './app/core/tema';

bootstrapApplication(App, {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter(rutas, withComponentInputBinding(), withViewTransitions({ skipInitialTransition: true })),
    provideHttpClient(withInterceptors([sesionInterceptor])),
    provideAppInitializer(async () => {
      // En orden: el interruptor necesita apiBase
      const config = inject(Config);
      const simulado = inject(Simulado);
      const sesion = inject(Sesion);
      await config.cargar();
      await simulado.cargar();
      sesion.restaurar(); // antes de la primera navegación: las guardas miran la sesión
    }),
    provideAppInitializer(() => void inject(Tema)),
  ],
}).catch((e) => console.error(e));
