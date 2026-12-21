import { DOCUMENT } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chatbubbleEllipsesOutline, cloudDownloadOutline, colorPaletteOutline, documentTextOutline, helpCircleOutline, imageOutline,
  informationCircleOutline, locationOutline, moonOutline, notificationsOutline, phonePortraitOutline, shieldCheckmarkOutline, speedometerOutline,
  sunnyOutline, textOutline, timeOutline, trashOutline, wifiOutline,
} from 'ionicons/icons';
import { UiAvatar, UiChip, UiFila, UiInterruptor, UiSegmentos, UiTarjeta, type OpcionSegmento } from '../ui';
import { aplicarParametros, aplicarVista, leerVista, type Letra } from './control';

/** Configuración con datos de ejemplo: los controles de apariencia ya cambian la pantalla. */
@Component({
  selector: 'app-pantalla-configuracion',
  imports: [IonContent, UiAvatar, UiChip, UiFila, UiInterruptor, UiSegmentos, UiTarjeta],
  template: `
    <ion-content>
      <header class="ui-cabecera">
        <div>
          <h1>Configuración</h1>
          <p>Cuenta, apariencia y privacidad</p>
        </div>
      </header>
      <div class="ui-pagina">
        <ui-tarjeta>
          <div class="ui-identidad">
            <ui-avatar nombre="Ana Torres" />
            <div class="ui-fila__texto">
              <span class="ui-fila__titulo">Ana Torres</span>
              <span class="ui-fila__detalle">ana.torres@ejemplo.ec</span>
              <ui-chip tono="acento" icono="shield-checkmark-outline">Ciudadanía</ui-chip>
            </div>
          </div>
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Apariencia</h2>
        <ui-tarjeta>
          <ui-segmentos etiqueta="Tema" [opciones]="temas" [valor]="oscuro() ? 'oscuro' : 'claro'" (valorChange)="oscuro.set($event === 'oscuro')" />
          <ui-segmentos etiqueta="Tamaño de letra" [opciones]="letras" [valor]="letra()" (valorChange)="letra.set($any($event))" />
        </ui-tarjeta>
        <ui-tarjeta lista>
          <ui-interruptor titulo="Alto contraste" detalle="Texto y bordes más marcados" icono="color-palette-outline" [(marcado)]="contraste" />
          <ui-interruptor titulo="Reducir animaciones" detalle="Menos movimiento en pantalla" icono="speedometer-outline" [(marcado)]="quieto" />
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Notificaciones</h2>
        <ui-tarjeta lista>
          <ui-interruptor titulo="Estado de mis reportes" icono="notifications-outline" [(marcado)]="avisos" />
          <ui-interruptor titulo="Cambio de semáforo" icono="notifications-outline" [(marcado)]="semaforo" />
          <ui-interruptor titulo="Recordatorio semanal" detalle="Domingos a las 9:00" icono="time-outline" [(marcado)]="recordatorio" />
          <ui-fila icono="moon-outline" titulo="Horario de silencio" valor="22:00 a 7:00" enlace />
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Privacidad y datos</h2>
        <ui-tarjeta lista>
          <ui-fila icono="location-outline" titulo="Ubicación aproximada" detalle="Se redondea a unos 100 m en tu teléfono antes de enviarse" />
          <ui-interruptor titulo="No publicar mi foto" detalle="Solo la ve quien revisa tu reporte" icono="image-outline" [(marcado)]="sinFoto" />
          <ui-fila icono="cloud-download-outline" titulo="Descargar mis datos" detalle="Un archivo JSON con tus reportes" enlace />
          <ui-fila icono="trash-outline" tono="peligro" titulo="Borrar mi cuenta" enlace />
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Uso de datos y almacenamiento</h2>
        <ui-tarjeta lista>
          <ui-interruptor titulo="Subir fotos solo con Wi-Fi" icono="wifi-outline" [(marcado)]="wifi" />
          <ui-fila icono="image-outline" titulo="Calidad de foto" valor="Media" enlace />
          <ui-fila icono="phone-portrait-outline" titulo="Espacio usado" detalle="Borrar la caché no toca lo que falta por enviar" valor="18 MB" enlace />
        </ui-tarjeta>

        <h2 class="ui-titulo-seccion">Ayuda y acerca de</h2>
        <ui-tarjeta lista>
          <ui-fila icono="help-circle-outline" titulo="Preguntas frecuentes" enlace />
          <ui-fila icono="chatbubble-ellipses-outline" titulo="Reportar un problema" enlace />
          <ui-fila icono="document-text-outline" titulo="Política de privacidad y términos" enlace />
          <ui-fila icono="information-circle-outline" titulo="Acerca de AEDEX" valor="Versión 1.0" enlace />
        </ui-tarjeta>
        <p class="ui-texto ui-suave">AEDEX no ofrece diagnóstico ni consejo médico.</p>
      </div>
    </ion-content>
  `,
})
export class PantallaConfiguracion {
  private readonly doc = inject(DOCUMENT);
  protected readonly temas: OpcionSegmento[] = [
    { valor: 'claro', etiqueta: 'Claro', icono: 'sunny-outline' },
    { valor: 'oscuro', etiqueta: 'Oscuro', icono: 'moon-outline' },
  ];
  protected readonly letras: OpcionSegmento[] = [
    { valor: 'normal', etiqueta: 'Normal' },
    { valor: 'grande', etiqueta: 'Grande' },
    { valor: 'muy-grande', etiqueta: 'Muy grande' },
  ];
  protected readonly oscuro = signal(false);
  protected readonly letra = signal<Letra>('normal');
  protected readonly contraste = signal(false);
  protected readonly quieto = signal(false);
  protected readonly avisos = signal(true);
  protected readonly semaforo = signal(true);
  protected readonly recordatorio = signal(true);
  protected readonly sinFoto = signal(false);
  protected readonly wifi = signal(true);

  constructor() {
    aplicarParametros(this.doc, inject(ActivatedRoute).snapshot.queryParamMap);
    const v = leerVista(this.doc);
    this.oscuro.set(v.oscuro);
    this.letra.set(v.letra);
    this.contraste.set(v.contraste);
    this.quieto.set(v.sinMovimiento);
    effect(() =>
      aplicarVista(this.doc, { oscuro: this.oscuro(), letra: this.letra(), contraste: this.contraste(), sinMovimiento: this.quieto() }),
    );
    addIcons({
      chatbubbleEllipsesOutline, cloudDownloadOutline, colorPaletteOutline, documentTextOutline, helpCircleOutline, imageOutline,
      informationCircleOutline, locationOutline, moonOutline, notificationsOutline, phonePortraitOutline, shieldCheckmarkOutline,
      speedometerOutline, sunnyOutline, textOutline, timeOutline, trashOutline, wifiOutline,
    });
  }
}
