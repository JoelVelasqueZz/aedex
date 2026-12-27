/**
 * Aviso de privacidad. Este archivo es IDÉNTICO en web/src/app/features/privacidad y en
 * movil/src/app/cuenta: web/test/privacidad.test.mjs falla si se diferencian.
 * Cada afirmación tiene su base técnica en docs/PRIVACIDAD.md: no cambiar una sin la otra.
 */
export const VIGENCIA = '26 de diciembre de 2026';
export const CONTACTO = 'velajoel2005@gmail.com';
export const CONEXIONES_GOOGLE = 'https://myaccount.google.com/linkedapps';

export interface Dato {
  que: string;
  para: string;
  cuanto: string;
}

export interface Seccion {
  titulo: string;
  /** Sin esto, la sección es para todos. La app muestra solo lo de cada quien; la web, todo. */
  solo?: 'ciudadania' | 'equipo';
  parrafos?: string[];
  datos?: Dato[];
  lista?: string[];
  enlace?: { texto: string; url: string };
}

export const INTRODUCCION =
  'AEDEX es un proyecto académico de vigilancia del dengue en El Oro. Aquí te contamos qué datos guarda, para qué, cuánto tiempo y cómo borrarlos. No vendemos tus datos ni los usamos para publicidad.';

export const SECCIONES: Seccion[] = [
  {
    titulo: 'Tu cuenta',
    datos: [
      {
        que: 'Nombre, correo y contraseña',
        para: 'Para que entres. La contraseña se guarda como un resumen que no permite leerla.',
        cuanto: 'Hasta que se elimine tu cuenta. No caduca sola.',
      },
      {
        que: 'Si entras con Google: tu nombre, tu correo y un identificador de tu cuenta',
        para: 'Para reconocerte sin contraseña. No recibimos tu contraseña de Google y no guardamos tu foto de perfil ni ninguna llave de acceso a tu cuenta. No vemos tus correos, contactos ni archivos.',
        cuanto: 'Igual: hasta que se elimine tu cuenta de AEDEX.',
      },
    ],
  },
  {
    titulo: 'Si reportas un criadero',
    solo: 'ciudadania',
    datos: [
      {
        que: 'El tipo de criadero, la fecha, el cantón y la ubicación redondeada a unos 100 m',
        para: 'Para encontrar y atender criaderos. El punto exacto no se guarda.',
        cuanto: 'Hasta que borres tus reportes o tu cuenta.',
      },
      {
        que: 'La foto, si la pones, sin los datos ocultos de la cámara (tampoco su GPS)',
        para: 'Para comprobar el criadero.',
        cuanto: 'Hasta que la quites, anules el reporte, o borres tus reportes o tu cuenta.',
      },
      {
        que: 'Un número de usuario en cada reporte, sin tu nombre ni tu correo',
        para: 'Para mostrarte «Mis reportes». Quien revisa el reporte no ve quién lo envió.',
        cuanto: 'Lo mismo que el reporte.',
      },
      {
        que: 'Una cuenta semanal de cuántas personas participan, con un código que no muestra tu usuario',
        para: 'Para saber si la gente usa AEDEX.',
        cuanto: '365 días.',
      },
    ],
  },
  {
    titulo: 'La foto de tu reporte',
    solo: 'ciudadania',
    parrafos: [
      'La foto de tu reporte la ve el equipo técnico y de supervisión de AEDEX, para comprobar el criadero. No mostramos tu nombre ni tu correo junto a la foto.',
      'Si activas «No publicar mi foto», la foto sigue siendo visible para el equipo técnico y de supervisión, porque la necesitan para revisar el reporte. Lo que cambia es que nunca se usará en ningún lugar público (por ejemplo, un informe o una página abierta).',
    ],
  },
  {
    titulo: 'Si trabajas en campo o en supervisión',
    solo: 'equipo',
    datos: [
      {
        que: 'Cada inspección: la ovitrampa, su estado, los huevos contados, tus observaciones, las fotos, la hora, la ubicación GPS y tu cuenta',
        para: 'Para los mapas, los indicadores y los pronósticos por zona.',
        cuanto: 'Sin plazo: son registros de trabajo.',
      },
      {
        que: 'Cuando instalas o mueves una ovitrampa: su ubicación, la hora y tu cuenta',
        para: 'Para saber dónde está y quién la colocó. Lo ve supervisión. No seguimos tu ubicación en otro momento.',
        cuanto: 'Mientras exista la ovitrampa.',
      },
      {
        que: 'Si eres técnico: qué parroquias tienes asignadas, quién las asignó y cuándo',
        para: 'Para mostrarte primero las ovitrampas de tu zona.',
        cuanto: 'Hasta que supervisión las cambie. Si se elimina tu cuenta, queda solo con tu número de usuario.',
      },
      {
        que: 'Si activas la verificación en dos pasos (supervisión y administración): la clave compartida con tu app autenticadora, cifrada, y tus códigos de recuperación, guardados de forma que no se pueden leer',
        para: 'Para pedirte un código al entrar. Los intentos fallidos se cuentan hasta 24 horas.',
        cuanto: 'Hasta que la desactives, te la restablezcan o se elimine tu cuenta.',
      },
      {
        que: 'Cuándo se activó, desactivó o restableció esa verificación, los códigos errados y el uso de un código de recuperación, con tu cuenta y quién lo hizo. Sin tu dirección IP',
        para: 'Para poder revisar un mal uso.',
        cuanto: '90 días; lo más antiguo se borra cuando se anota algo nuevo.',
      },
    ],
  },
  {
    titulo: 'Seguridad del servicio',
    datos: [
      {
        que: 'Qué persona del equipo abrió la foto de un reporte, o qué cambió en él o en una inspección',
        para: 'Para poder revisar un mal uso.',
        cuanto: '90 días.',
      },
      {
        que: 'Cuántos reportes llegan al día desde tu cuenta y desde tu conexión (dirección IP)',
        para: 'Para frenar abusos.',
        cuanto: '2 días.',
      },
      {
        que: 'Cuántas peticiones llegan por minuto desde tu dirección IP',
        para: 'Para frenar ataques.',
        cuanto: '1 minuto.',
      },
      {
        que: 'Al abrir esta página, el panel web o la app en el navegador: tu dirección IP, la página, la hora y el tipo de navegador',
        para: 'Para encontrar fallos. No pasa al usar la app de Android.',
        cuanto: 'Hasta que el registro se llena y se borra lo más antiguo. No tiene una fecha fija.',
      },
      {
        que: 'Copias de seguridad de todo lo anterior, menos de los registros de visitas',
        para: 'Para recuperar el servicio si algo falla.',
        cuanto: 'En la nube, 14 días y hasta 7 más antes de borrarse del todo. En el servidor quedan las 7 más recientes.',
      },
    ],
    parrafos: [
      'Un límite que debes conocer: la dirección IP y el número de usuario de esos conteos pueden quedar algo más de tiempo en los archivos internos del servidor, hasta que el sistema los reescribe.',
    ],
  },
  {
    titulo: 'Si usas AEDEX en el navegador',
    parrafos: [
      'Tu sesión, tus ajustes, lo que aún no se ha enviado (con sus fotos) y los mapas descargados se guardan en ese navegador o en la app añadida a tu pantalla de inicio, que no los comparten entre sí. No usamos cookies.',
      'Se borran al eliminar los datos del sitio o quitar la app. El navegador también puede borrarlos por su cuenta si pasa tiempo sin usarla: envía lo pendiente en cuanto tengas señal.',
    ],
  },
  {
    titulo: 'Quién más interviene',
    lista: [
      'Microsoft Azure: aloja el servidor y las copias de seguridad, en Estados Unidos.',
      'Google: si el botón «Continuar con Google» está en la pantalla, tu navegador lo descarga de Google, que ve tu dirección IP aunque no lo uses. Si entras con él, Google sabe que usas AEDEX.',
      'Stadia Maps y OpenStreetMap: envían las imágenes del mapa. Ven tu dirección IP y la zona que miras, no tus reportes ni tu cuenta.',
    ],
  },
  {
    titulo: 'Anular o borrar tus reportes',
    solo: 'ciudadania',
    lista: [
      'Anular uno: en «Mis reportes», mientras no se haya atendido. Se borra su foto y deja de contar. El registro anulado se conserva, sin foto, hasta que borres todos tus reportes o tu cuenta.',
      'Borrarlos todos, con sus fotos: en «Mis reportes».',
    ],
  },
  {
    titulo: 'Eliminar tu cuenta',
    parrafos: [
      'Si eres ciudadano o ciudadana: en la app, «Más», «Eliminar mi cuenta». Se borran tu cuenta y todos tus reportes, con sus fotos. Lo confirmas con tu contraseña o, si entras con Google y no tienes, con Google.',
      'Si trabajas en campo o en supervisión, pide la baja a quien administra AEDEX en tu institución.',
      'Lo borrado puede seguir en las copias de seguridad hasta que se reemplazan.',
      'Quitar AEDEX en tu cuenta de Google corta esa conexión, pero no borra tu cuenta de AEDEX: para eso usa «Eliminar mi cuenta».',
    ],
    enlace: { texto: 'Ver las apps conectadas a tu cuenta de Google', url: CONEXIONES_GOOGLE },
  },
  {
    titulo: 'Ver y corregir tus datos',
    parrafos: ['En la app, «Más», puedes cambiar tu nombre y descargar un archivo con tus datos.'],
  },
];

export const CIERRE = 'AEDEX no ofrece diagnóstico ni consejo médico. Si este aviso cambia, cambiará también su fecha.';
