import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { delay, of, throwError, timer, switchMap } from 'rxjs';
import { esApiPropia, urlApi } from '../api';
import { Demo } from './demo';
import { TRAMPAS_DEMO, TRAMPA_QUE_RECHAZA, ZONAS_DEMO, esDemo } from './demo-datos';

/** Lo que tarda el envío simulado, para que se vea «Enviando». */
const ESPERA_MS = 600;

/** Modo demostración: va antes del interceptor de sesión y contesta sin salir del teléfono. */
export const demoInterceptor: HttpInterceptorFn = (req, next) => {
  // La sesión queda fuera: simular sin señal no puede impedir volver a entrar
  if (!esApiPropia(req.url) || req.url.startsWith(`${urlApi('auth')}/api/auth/`)) return next(req);

  const demo = inject(Demo);
  // La ruta simulada vive en el teléfono: está disponible con o sin señal
  if (demo.datos() && req.method === 'GET') {
    const cuerpo = req.url.endsWith('/api/trampas') ? TRAMPAS_DEMO : req.url.endsWith('/api/zonas') ? ZONAS_DEMO : null;
    if (cuerpo) return of(new HttpResponse({ status: 200, body: cuerpo })).pipe(delay(300));
  }
  if (demo.sinSenal()) return throwError(() => new HttpErrorResponse({ status: 0, url: req.url }));

  // También con el modo ya apagado: puede quedar en la cola una inspección simulada
  if (req.method === 'POST' && req.body instanceof FormData) {
    const { objeto_id } = JSON.parse(String(req.body.get('datos') ?? '{}'));
    if (objeto_id && esDemo(objeto_id)) {
      return timer(ESPERA_MS).pipe(
        switchMap(() =>
          objeto_id === TRAMPA_QUE_RECHAZA
            ? throwError(() => new HttpErrorResponse({
                status: 422, url: req.url, error: { message: 'La captura está fuera de la geocerca de la trampa' },
              }))
            : of(new HttpResponse({ status: 201, body: {} })),
        ),
      );
    }
  }

  return next(req);
};
