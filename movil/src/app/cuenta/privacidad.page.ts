import { Component } from '@angular/core';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

/** Borrador para la presentación: no es un texto legal revisado. */
@Component({
  selector: 'app-privacidad',
  imports: [IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar],
  styles: `
    h2 { margin: var(--espacio-5) 0 var(--espacio-2); font-size: var(--letra-subtitulo); font-weight: 700; }
    p, li { line-height: 1.5; }
    p { margin: 0 0 var(--espacio-2); }
    ul { margin: 0; padding-inline-start: var(--espacio-5); }
    .borrador { margin-bottom: var(--espacio-4); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button defaultHref="/ajustes" text="" aria-label="Volver" /></ion-buttons>
        <ion-title>Privacidad</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="vt-pagina">
        <p class="borrador"><span class="vt-chip vt-chip--medio">Versión provisional</span></p>
        <section class="vt-tarjeta">
          <p>
            AEDEX es un proyecto académico de vigilancia del dengue. Esta política es un borrador y se
            revisará antes de usar la app fuera del curso.
          </p>
          <h2>Qué se guarda</h2>
          <ul>
            <li>Tu correo y tu rol, para iniciar sesión.</li>
            <li>Cada inspección: la trampa, su estado, los huevos contados, tus observaciones, hasta 4 fotos, la hora y la ubicación GPS del momento.</li>
          </ul>
          <h2>Para qué</h2>
          <p>Solo para la vigilancia entomológica: mapas de riesgo, indicadores y pronósticos por zona. No se vende ni se comparte con terceros.</p>
          <h2>Mapas del panel web</h2>
          <p>
            Para dibujar el mapa, el navegador pide las imágenes (teselas) directamente a Stadia Maps o a
            OpenStreetMap. Ese proveedor ve tu dirección IP y la zona que miras; no recibe tus inspecciones.
          </p>
          <h2>En este teléfono</h2>
          <p>
            La ruta descargada, la sesión, los borradores y las inspecciones sin enviar se guardan en el teléfono, sin
            cifrar, hasta que se envían o los descartas. De lo enviado queda solo la trampa y la hora. Puedes borrar la ruta
            y lo ya enviado en Ajustes, Datos guardados.
          </p>
          <h2>Permisos</h2>
          <p>La cámara se usa para leer etiquetas y tomar las fotos; la ubicación, solo al registrar una inspección.</p>
        </section>
      </div>
    </ion-content>
  `,
})
export class PrivacidadPage {}
