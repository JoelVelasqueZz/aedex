import { Component, inject } from '@angular/core';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { Permisos } from '../core/permisos';
import { masDe } from '../core/pestanas';
import { ROLES_CAMPO, ROL_CIUDADANO, Sesion } from '../core/sesion';
import { CIERRE, CONTACTO, INTRODUCCION, SECCIONES, VIGENCIA } from './privacidad.textos';

/** El aviso (privacidad.textos.ts, el mismo del panel) y lo propio del teléfono: cifrado y permisos. */
@Component({
  selector: 'app-privacidad',
  imports: [IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar],
  styles: `
    h2 { margin: var(--espacio-6) 0 var(--espacio-2); font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); color: var(--titulo); }
    p, li { line-height: 1.6; }
    p { margin: 0 0 var(--espacio-3); }
    ul { display: grid; gap: var(--espacio-2); margin: 0 0 var(--espacio-3); padding-inline-start: var(--espacio-5); }
    .texto { padding: var(--espacio-3) var(--espacio-5) var(--espacio-6); font-size: var(--letra-cuerpo); }
    .fecha { color: var(--suave); font-size: var(--letra-detalle); }
    .dato { margin: 0 0 var(--espacio-4); padding-inline-start: var(--espacio-4); border-inline-start: 2px solid var(--borde); }
    .dato p { margin: 0; }
    h3 { margin: 0 0 var(--espacio-1); font-size: inherit; line-height: 1.4; color: var(--titulo); }
    a { overflow-wrap: anywhere; }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button [defaultHref]="volver" text="" aria-label="Volver" /></ion-buttons>
        <ion-title>Privacidad</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="texto">
          <p class="fecha">Vigente desde el {{ vigencia }}</p>
          <p>{{ introduccion }}</p>
          @for (s of secciones; track s.titulo) {
            <h2>{{ s.titulo }}</h2>
            @for (d of s.datos; track d.que) {
              <div class="dato">
                <h3>{{ d.que }}</h3>
                <p>{{ d.para }}</p>
                <p><strong>Cuánto tiempo:</strong> {{ d.cuanto }}</p>
              </div>
            }
            @if (s.lista) {
              <ul>
                @for (l of s.lista; track l) { <li>{{ l }}</li> }
              </ul>
            }
            @for (p of s.parrafos; track p) { <p>{{ p }}</p> }
            @if (s.enlace; as e) { <p><a [href]="e.url" target="_blank" rel="noopener">{{ e.texto }}</a></p> }
          }
          <h2>Contacto</h2>
          <p>Para cualquier duda o pedido sobre tus datos, escribe a <a href="mailto:{{ contacto }}">{{ contacto }}</a>.</p>
          <p class="fecha">{{ cierre }}</p>
          @if (ciudadano) {
            <h2>Lo que queda en tu teléfono</h2>
            <p>{{ sesionGuardada }}</p>
            <p>El borrador y los reportes sin enviar se guardan sin cifrar, hasta que se envían o los descartas.</p>
            <h2>Permisos</h2>
            <p>La cámara se usa solo para la foto del reporte; la ubicación, solo al hacer un reporte.</p>
          }
          @if (campo) {
          <h2>En este teléfono</h2>
          <p>{{ sesionGuardada }}</p>
          <p>
            Las imágenes del mapa ya vistas se guardan para no pedirlas otra vez. La ruta descargada, los borradores y las inspecciones sin enviar se guardan sin cifrar. Lo que no se ha enviado
            sigue ahí hasta que se envía o lo descartas. De lo enviado queda solo la ovitrampa y la hora. Puedes borrar la ruta
            y lo ya enviado en Más, Avanzado, Datos guardados.
          </p>
          <h2>Permisos</h2>
          <p>La cámara se usa para leer etiquetas y tomar las fotos; la ubicación, solo al registrar una inspección.</p>
          }
      </div>
    </ion-content>
  `,
})
export class PrivacidadPage {
  private readonly rol = inject(Sesion).usuario()?.rol;
  /**
   * Según dónde corre (`core/almacen-seguro.ts`): en Android el plugin cifra con el Keystore y, si no logra iniciarlo,
   * guarda sin cifrar; en el navegador va a `localStorage`.
   */
  readonly sesionGuardada = inject(Permisos).nativo
    ? 'Tu sesión se guarda cifrada con las claves seguras de Android, hasta que la cierras. Si tu teléfono no las tiene disponibles, se guarda sin cifrar.'
    : 'Tu sesión se guarda en este navegador, sin cifrar, hasta que la cierras.';
  /** Sin sesión se muestra todo. */
  readonly ciudadano = !this.rol || this.rol === ROL_CIUDADANO;
  readonly campo = !this.rol || ROLES_CAMPO.includes(this.rol);
  readonly vigencia = VIGENCIA;
  readonly contacto = CONTACTO;
  readonly introduccion = INTRODUCCION;
  readonly cierre = CIERRE;
  readonly secciones = SECCIONES.filter(({ solo }) => !solo || (solo === 'ciudadania' ? this.ciudadano : this.campo));
  readonly volver = this.rol ? masDe(this.rol) : '/login';
}
