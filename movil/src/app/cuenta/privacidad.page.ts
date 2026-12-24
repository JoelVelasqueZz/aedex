import { Component, inject } from '@angular/core';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { Permisos } from '../core/permisos';
import { masDe } from '../core/pestanas';
import { ROLES_CAMPO, ROL_CIUDADANO, Sesion } from '../core/sesion';

/** Borrador para la presentación: no es un texto legal revisado. */
@Component({
  selector: 'app-privacidad',
  imports: [IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar],
  styles: `
    h2 { margin: var(--espacio-6) 0 var(--espacio-2); font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); color: var(--titulo); }
    p, li { line-height: 1.6; }
    p { margin: 0 0 var(--espacio-3); }
    ul { display: grid; gap: var(--espacio-2); margin: 0 0 var(--espacio-3); padding-inline-start: var(--espacio-5); }
    .texto { padding: var(--espacio-3) var(--espacio-5) var(--espacio-6); font-size: var(--letra-cuerpo); }
    .borrador { margin: 0 0 var(--espacio-2); font-weight: var(--peso-etiqueta); color: var(--suave); }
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
          <p class="borrador">Versión provisional</p>
          <p>
            AEDEX es un proyecto académico de vigilancia del dengue. Esta política es un borrador y se
            revisará antes de usar la app fuera del curso.
          </p>
          @if (ciudadano) {
            <h2>Tu cuenta</h2>
            <p>Tu nombre, tu correo y tu contraseña (guardada como un resumen que no permite leerla), para iniciar sesión.</p>
            <h2>Si reportas un criadero</h2>
            <ul>
              <li>El tipo de criadero y la fecha.</li>
              <li>La foto, si la pones, sin metadatos (tampoco el GPS de la cámara).</li>
              <li>La ubicación redondeada a unos 100 m. El punto exacto no se guarda.</li>
              <li>Un identificador de tu usuario, sin nombre ni correo, solo para mostrar «Mis reportes».</li>
              <li>Para frenar abusos, cuántos reportes llegan desde tu conexión (dirección IP), durante 2 días.</li>
            </ul>
            <p>Puedes anular un reporte, en «Mis reportes», mientras no se haya atendido: se borra su foto y deja de contar. Allí mismo puedes borrar todos tus reportes, con sus fotos. Y puedes eliminar tu cuenta en «Más»: se borran la cuenta y todos tus reportes. Más información en la página «Eliminar tu cuenta» del panel web.</p>
          }
          @if (ciudadano) {
            <!-- Texto de docs/BORRADOR-PRIVACIDAD.md: no ampliarlo sin ampliar antes el borrador -->
            <h2>La foto de tu reporte</h2>
            <p>La foto de tu reporte la ve el equipo técnico y de supervisión de AEDEX, para comprobar el criadero. No mostramos tu nombre ni tu correo junto a la foto.</p>
            <p>Si activas <strong>No publicar mi foto</strong>, la foto sigue siendo visible para el equipo técnico y de supervisión, porque la necesitan para revisar el reporte. Lo que cambia es que nunca se usará en ningún lugar público (por ejemplo, un informe o una página abierta).</p>
            <p>Puedes anular un reporte mientras no se haya atendido: se borra su foto y deja de contar. Puedes borrar todos tus reportes, o tu cuenta, cuando quieras. El registro anulado se conserva, sin foto, hasta que borres todos tus reportes o tu cuenta.</p>
          }
          @if (campo) {
          <h2>Qué se guarda</h2>
          <ul>
            <li>Tu correo y tu rol, para iniciar sesión.</li>
            <li>Cada inspección: la ovitrampa, su estado, los huevos contados, tus observaciones, hasta 4 fotos, la hora y la ubicación GPS del momento.</li>
          </ul>
          <h2>Para qué</h2>
          <p>Solo para la vigilancia entomológica: mapas de riesgo, indicadores y pronósticos por zona. No se vende ni se comparte con terceros.</p>
          }
          @if (ciudadano) {
            <h2>Lo que queda en tu teléfono</h2>
            <p>{{ sesionGuardada }}</p>
            <p>El borrador y los reportes sin enviar se guardan sin cifrar, hasta que se envían o los descartas.</p>
            <h2>Permisos</h2>
            <p>La cámara se usa solo para la foto del reporte; la ubicación, solo al hacer un reporte.</p>
          }
          @if (campo) {
          <h2>Mapas del panel web</h2>
          <p>
            Para dibujar el mapa, el navegador pide las imágenes (teselas) directamente a Stadia Maps o a
            OpenStreetMap. Ese proveedor ve tu dirección IP y la zona que miras; no recibe tus inspecciones.
          </p>
          <h2>Mapa de la app</h2>
          <p>
            El teléfono pide las imágenes del mapa directamente a OpenStreetMap, que ve tu dirección IP y la zona que
            miras. Las ya vistas se guardan en el teléfono para no pedirlas otra vez.
          </p>
          <h2>En este teléfono</h2>
          <p>{{ sesionGuardada }}</p>
          <p>
            La ruta descargada, los borradores y las inspecciones sin enviar se guardan sin cifrar. Lo que no se ha enviado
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
  readonly volver = this.rol ? masDe(this.rol) : '/login';
}
