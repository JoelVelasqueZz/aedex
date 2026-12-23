import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';

/**
 * Página pública que explica cómo borrar la cuenta y los datos de AEDEX. No pide ni recibe nada:
 * el borrado se hace dentro de la app, con la contraseña de la persona.
 */
@Component({
  selector: 'app-eliminar-cuenta',
  imports: [Logo, PieDemo, RouterLink],
  template: `
    <a class="marca" routerLink="/login" aria-label="AEDEX, ir a la entrada"><app-logo />AEDEX</a>
    <main>
      <h1>Eliminar tu cuenta de AEDEX</h1>
      <p>Puedes borrar tu cuenta y tus reportes cuando quieras. Se hace dentro de la app, con tu contraseña, para que nadie más pueda hacerlo por ti.</p>

      <h2>Si usas la app como ciudadano o ciudadana</h2>
      <ol>
        <li>Abre AEDEX y entra a <strong>Más</strong>.</li>
        <li>En <strong>Mi cuenta y mis datos</strong>, toca <strong>Eliminar mi cuenta</strong>.</li>
        <li>Escribe tu contraseña y confirma.</li>
      </ol>

      <h2>Qué se borra</h2>
      <ul>
        <li>Tu cuenta: nombre, correo y contraseña.</li>
        <li>Todos tus reportes de criaderos, con sus fotos.</li>
        <li>Lo que la app guardó en tu teléfono: tu cantón, tu lista del patio y tu recordatorio.</li>
      </ul>
      <p>No se puede deshacer. Si algo falla a medias, puedes repetir el borrado y termina sin errores.</p>

      <h2>Qué puede quedar</h2>
      <p>Los conteos agregados (por ejemplo, cuántos reportes hubo en un cantón en una semana) no se pueden atribuir a una persona, por lo que no se modifican. Las copias de seguridad que mantenga quien administra el servicio se eliminan con su ciclo normal de rotación.</p>

      <h2>Si trabajas en campo o en supervisión</h2>
      <p>Tus inspecciones son registros de trabajo. Pide la baja de tu cuenta a quien administra AEDEX en tu institución.</p>

      <h2>Si ya no tienes la app o la contraseña</h2>
      <p>Instala AEDEX otra vez, entra con tu cuenta y sigue los pasos de arriba. Sin la contraseña todavía no se puede pedir el borrado: cuando haya un contacto, se publicará aquí.</p>

      <h2>Sobre este texto</h2>
      <p>AEDEX no ofrece diagnóstico ni consejo médico. Este texto es provisional y se revisará antes de usar la app fuera del curso.</p>
      <p><a routerLink="/privacidad">Privacidad (versión provisional)</a></p>
    </main>
    <app-pie-demo />
  `,
  host: { class: 'lectura-publica' },
})
export class EliminarCuenta {}
