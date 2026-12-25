import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';
import { CONEXIONES_GOOGLE, CONTACTO } from '../privacidad/privacidad.textos';

/**
 * Página pública que explica cómo borrar la cuenta y los datos de AEDEX. No pide ni recibe nada:
 * el borrado se hace dentro de la app, con la contraseña de la persona o, si no tiene, con su cuenta de Google.
 */
@Component({
  selector: 'app-eliminar-cuenta',
  imports: [Logo, PieDemo, RouterLink],
  template: `
    <a class="marca" routerLink="/login" aria-label="AEDEX, ir a la entrada"><app-logo />AEDEX</a>
    <main>
      <h1>Eliminar tu cuenta de AEDEX</h1>
      <p>Puedes borrar tu cuenta y tus reportes cuando quieras. Se hace dentro de la app, con tu contraseña o con Google, para que nadie más pueda hacerlo por ti.</p>

      <h2>Si usas la app como ciudadano o ciudadana</h2>
      <ol>
        <li>Abre AEDEX y entra a <strong>Más</strong>.</li>
        <li>En <strong>Mi cuenta y mis datos</strong>, toca <strong>Eliminar mi cuenta</strong>.</li>
        <li>Escribe tu contraseña y confirma. Si entras con Google y no tienes contraseña de AEDEX, elige la misma cuenta de Google.</li>
      </ol>

      <h2>Qué se borra</h2>
      <ul>
        <li>Tu cuenta: nombre, correo, contraseña y, si entras con Google, el identificador que nos dio.</li>
        <li>Todos tus reportes de criaderos, con sus fotos.</li>
        <li>Lo que la app guardó en tu teléfono: tu cantón, tu lista del patio y tu recordatorio.</li>
      </ul>
      <p>No se puede deshacer. Si algo falla a medias, puedes repetir el borrado y termina sin errores.</p>

      <h2>Qué puede quedar</h2>
      <p>Los conteos agregados (por ejemplo, cuántos reportes hubo en un cantón en una semana) no se pueden atribuir a una persona, por lo que no se modifican. Lo borrado puede seguir en las copias de seguridad hasta que se reemplazan: en la nube, 14 días y hasta 7 más; en el servidor quedan las 7 más recientes.</p>

      <h2>Si entras con Google</h2>
      <p>Quitar AEDEX en <a [href]="conexiones" target="_blank" rel="noopener">tu cuenta de Google</a> corta esa conexión, pero no borra tu cuenta de AEDEX ni tus reportes. Elimina primero tu cuenta con los pasos de arriba.</p>

      <h2>Si trabajas en campo o en supervisión</h2>
      <p>Tus inspecciones son registros de trabajo. Pide la baja de tu cuenta a quien administra AEDEX en tu institución.</p>

      <h2>Si ya no tienes la app o la contraseña</h2>
      <p>Si tienes la contraseña o entras con Google, instala AEDEX otra vez, entra y sigue los pasos de arriba. Si no puedes entrar, escribe a <a href="mailto:{{ contacto }}">{{ contacto }}</a> desde el mismo correo de tu cuenta y pide que la eliminemos.</p>

      <h2>Más información</h2>
      <p>AEDEX no ofrece diagnóstico ni consejo médico.</p>
      <p><a routerLink="/privacidad">Privacidad en AEDEX</a></p>
    </main>
    <app-pie-demo />
  `,
  host: { class: 'lectura-publica' },
})
export class EliminarCuenta {
  protected readonly contacto = CONTACTO;
  protected readonly conexiones = CONEXIONES_GOOGLE;
}
