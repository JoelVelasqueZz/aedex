import 'fake-indexeddb/auto';
import { Component, Type } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { IonBackButton, IonButton } from '@ionic/angular';
import { AppComponent } from '../app.component';
import { tokenDePrueba } from '../testing/testing';
import { Sesion } from './sesion';
import { Volver } from './volver';

@Component({ template: '' })
class Vacia {}

/** Como Mapa e Historial: se abren desde «Más», pero viven en su propia pila de pestañas. */
@Component({ imports: [IonBackButton], template: `<div class="ion-page"><ion-back-button defaultHref="/ajustes" /></div>` })
class ConFlecha {}

/** Como Revisión: la flecha es un botón de la pantalla. */
@Component({ imports: [IonButton], template: `<div class="ion-page"><ion-button data-volver (click)="veces = veces + 1" /></div>` })
class ConBoton {
  veces = 0;
}

/** Una pantalla guardada debajo de la que se ve. */
@Component({ imports: [IonBackButton], template: `<div class="ion-page ion-page-hidden"><ion-back-button defaultHref="/ajustes" /></div><div class="ion-page">Raíz</div>` })
class FlechaTapada {}

/** Lo que hace Ionic con el botón o el gesto de Android: gana la prioridad más alta y puede pasar al siguiente. */
export function gestoVolver(): void {
  const lista: { prioridad: number; fn: (seguir: () => void) => unknown }[] = [];
  document.dispatchEvent(new CustomEvent('ionBackButton', { detail: { register: (prioridad: number, fn: (s: () => void) => unknown) => lista.push({ prioridad, fn }) } }));
  const seguir = (): void => {
    lista.sort((a, b) => a.prioridad - b.prioridad);
    lista.pop()?.fn(seguir);
  };
  seguir();
}

describe('volver con el gesto de Android', () => {
  let minimizar: ReturnType<typeof vi.fn>;
  let router: Router;
  const rutas = ['login', 'ruta', 'mapa', 'pendientes', 'ajustes', 'revision', 'metricas', 'ciudadano/inicio', 'ciudadano/reportar', 'ciudadano/mis-reportes', 'ciudadano/ajustes'];

  beforeEach(() => {
    localStorage.clear();
    minimizar = vi.fn(async () => undefined);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideRouter(rutas.map((path) => ({ path, component: Vacia })))] });
    router = TestBed.inject(Router);
    TestBed.inject(Volver).minimizar = minimizar as never;
  });

  async function en<T>(url: string, rol: string | null, pantalla: Type<T>) {
    TestBed.inject(Sesion).usar(rol && tokenDePrueba(rol));
    TestBed.createComponent(AppComponent);
    await router.navigateByUrl(url);
    const f = TestBed.createComponent(pantalla);
    document.body.appendChild(f.nativeElement as HTMLElement);
    f.detectChanges();
    return f;
  }

  it('sin nada debajo hace lo mismo que la flecha: va a su destino', async () => {
    await en('/mapa', 'TECNICO', ConFlecha);
    gestoVolver();
    await vi.waitFor(() => expect(router.url).toBe('/ajustes'));
    expect(minimizar).not.toHaveBeenCalled();
  });

  it('una flecha propia de la pantalla se pulsa una sola vez, aunque el gesto se repita', async () => {
    const f = await en('/revision', 'SUPERVISOR', ConBoton);
    gestoVolver();
    gestoVolver();
    expect(f.componentInstance.veces).toBe(1);
  });

  it.each([
    ['TECNICO', '/pendientes', '/ruta'],
    ['TECNICO', '/ajustes', '/ruta'],
    ['SUPERVISOR', '/metricas', '/revision'],
    ['ADMIN', '/ajustes', '/revision'],
    ['CIUDADANO', '/ciudadano/reportar', '/ciudadano/inicio'],
    ['CIUDADANO', '/ciudadano/mis-reportes', '/ciudadano/inicio'],
  ])('%s: desde la pestaña %s vuelve a su inicio', async (rol, desde, inicio) => {
    await en(desde, rol, FlechaTapada);
    gestoVolver();
    await vi.waitFor(() => expect(router.url).toBe(inicio));
  });

  it.each([['TECNICO', '/ruta'], ['SUPERVISOR', '/revision'], ['ADMIN', '/revision'], ['CIUDADANO', '/ciudadano/inicio'], [null, '/login']])(
    '%s: desde %s sale de la app y no cambia de pantalla',
    async (rol, url) => {
      await en(url, rol, FlechaTapada);
      gestoVolver();
      await vi.waitFor(() => expect(minimizar).toHaveBeenCalledTimes(1));
      expect(router.url).toBe(url);
    },
  );
});
