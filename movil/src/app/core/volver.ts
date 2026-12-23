import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { NavController, Platform } from '@ionic/angular';
import { pestanasDe } from './pestanas';
import { Sesion } from './sesion';

/** Por encima del «volver» de Ionic (0) y por debajo de lo que resuelve una pantalla (10) y de hojas y diálogos (100). */
const PRIORIDAD = 1;
/** Mientras se cierra una pantalla, su flecha sigue a la vista: un segundo gesto volvería dos veces. */
const PAUSA = 350;

/**
 * El gesto y el botón «volver» de Android hacen lo mismo que la flecha de la pantalla: la pulsan.
 * Ionic solo mira si hay algo debajo en la misma pila; el Mapa y el Historial se abren desde «Más»
 * en una pila propia, y sin el destino de la flecha no volvían a ningún lado.
 * Sin flecha, una pestaña vuelve al inicio de su rol, y el inicio y la entrada salen de la app.
 */
@Injectable({ providedIn: 'root' })
export class Volver {
  private readonly documento = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly nav = inject(NavController);
  private readonly plataforma = inject(Platform);
  private readonly sesion = inject(Sesion);
  private ultimo = 0;
  /** Se puede cambiar en las pruebas (el plugin es un proxy). */
  minimizar = () => App.minimizeApp();

  escuchar(): void {
    this.plataforma.backButton.subscribeWithPriority(PRIORIDAD, () => this.volver());
  }

  private volver(): void {
    const ahora = Date.now();
    if (ahora - this.ultimo < PAUSA) return;
    this.ultimo = ahora;
    // «Actualización requerida» y «Mantenimiento» tapan la app: debajo no se navega
    if (this.documento.querySelector('.ui-bloqueo')) return void this.minimizar();
    const flecha = this.flecha();
    if (flecha) return flecha.click();
    const pestanas = pestanasDe(this.sesion.usuario()?.rol);
    const inicio = pestanas[0].href;
    const aqui = this.router.url.split('?')[0];
    if (this.sesion.usuario() && aqui !== inicio && pestanas.some((p) => p.href === aqui)) void this.nav.navigateRoot(inicio);
    else void this.minimizar();
  }

  /** La de la pantalla que se ve: las que Ionic guarda debajo también siguen en el documento. */
  private flecha(): HTMLElement | undefined {
    return [...this.documento.querySelectorAll<HTMLElement>('ion-back-button, [data-volver]')].filter((e) => !e.closest('.ion-page-hidden')).at(-1);
  }
}
