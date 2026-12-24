# Mapa del panel web

## Pantalla

Responde «¿dónde hay que actuar hoy?». La provincia se abre en relieve 3D (o en plano, con «Ver en plano» o si el equipo no puede con el 3D). Se baja en tres pasos:

1. **Provincia:** los 14 cantones, cada uno con un tono distinto al de sus vecinos.
2. **Cantón:** al tocarlo, la cámara se acerca sin salir del 3D y el cantón se divide en todas sus parroquias. A la izquierda queda la lista con sus datos; tocar una, en la lista o en el mapa, la resalta y la acerca.
3. **Calles:** con «Ver calles» o tocando otra vez la parroquia resaltada. «Ver parroquias» vuelve al paso 2 y «Toda la provincia», al 1, sin parroquia elegida.

Todo funciona también con teclado. Con «Reducir animaciones» la cámara salta sin moverse, y en plano los tres pasos son los mismos.

El mapa ocupa todo lo que queda junto al menú y lo demás flota encima:

- **Panel de prioridades** a la izquierda, abierto al entrar: la respuesta en el título y la lista de lugares por atender. En el mismo sitio se abren los demás paneles, uno a la vez.
- **Riel** a la derecha: Prioridades, Capas, Filtros, Herramientas, Leyenda y Acerca de los datos. Capas, Filtros y Mapa base comparten panel, con pestañas.
- **Arriba a la derecha:** «Ocultar paneles» (Alt + P), «Ver en plano» o «Ver en 3D» y «Modo sala», que recorre las prioridades para presentarlas. En ventanas de hasta 1300 px quedan como iconos, con su nombre al pasar el cursor, para no tapar el título de la lista.
- **«SIMULADO»**, los avisos y los filtros activos, arriba, en el espacio que dejan los paneles. El aviso completo está en «Acerca de los datos».
- **Semanas y leyenda** abajo, en un panel que también se pliega: barra de semanas, contadores y escala de color, con «Sin datos» rayado. Abre desplegado en la provincia y plegado dentro de un cantón, donde queda una sola leyenda corta y el botón «Semanas»; la leyenda completa sigue en su panel del riel. En las calles hay además una escala gráfica; en el relieve, la altura del punto señalado. No se muestran latitud ni longitud.
- En pantallas estrechas, el riel va abajo y los paneles son una hoja inferior.

**Símbolos.** En el relieve, cada columna es una ovitrampa con huevos y su altura es la cantidad. El tono de cantones y parroquias **solo separa vecinos, no es un dato**; qué parte de las ovitrampas leídas tenía huevos lo dice el punto de color junto a cada nombre. En las calles, un marcador con la cifra de huevos y el color de su gravedad; las ovitrampas sin huevos, sin lectura o sin lectura conocida son puntos pequeños distintos entre sí. Los cortes de gravedad son los de las alertas.

**Parroquias en las calles.** Cada una lleva un relleno suave con el mismo color que en la lista y en el 3D, sin repetir ninguno dentro del cantón. La cabecera que se ve a través de sus urbanas no gasta color. El límite es una línea continua con un borde de contraste, más gruesa al acercar, para que no parezca una calle. Al elegir una parroquia, las demás se atenúan.

**Nombres.** Sobre el mapa van solo los nombres; las cifras («3 de 7 leídas con huevos») salen al pasar el cursor, con el foco del teclado o al elegir la parroquia. El nombre se coloca dentro de la parte visible de su parroquia y la sigue al mover o acercar el mapa. Ningún nombre de parroquia queda debajo de un marcador, de otro nombre o de un panel: si no cabe en su sitio, se aparta y una línea lo une a su parroquia. Los barrios no se dibujan (tapaban esos nombres); siguen en el buscador, los filtros, su ficha y el CSV.

**Agua.** Dentro del límite oficial no se pinta agua: el relieve no distingue un estero de una llanura a nivel del mar y salían manchas. Por eso los esteros que el límite incluye se ven como territorio.

**«Sin focos».** El aviso sale solo si no hay focos simulados ni ovitrampas con huevos en el periodo, también las registradas a mano.

Distancias y áreas salen en las unidades elegidas en Ajustes; el CSV siempre en metros.

## Parroquias

- **Selector** junto al de cantón. La lista pone primero la cabecera, con sus parroquias urbanas debajo, y después las rurales. Un nombre repetido lleva su cantón: «Bellamaría (Balsas)».
- **Contornos** en las calles: línea continua para todas, más gruesa en las oficiales que en las urbanas.
- **Resumen por parroquia:** ovitrampas, lecturas y huevos. Las urbanas son una subdivisión: ya están contadas en su cabecera y no se suman otra vez. Donde no hay ovitrampas dice «Sin ovitrampas», no cero.
- La misma parroquia filtra Resumen, Ovitrampas, Inspecciones (también el CSV) y Alertas.
- **Dos fuentes, siempre distintas en pantalla:** límites oficiales del Ministerio de Gobierno (CONALI, CC BY 4.0) y urbanas de la **Prefectura de El Oro**, que no declara licencia y se usan como información pública (LOTAIP 2023). Detalle en [FUENTES.md](fase5/FUENTES.md#límites-cantonales-y-parroquiales).
- **Quitar las urbanas:** `PARROQUIAS_URBANAS=no` en `.env` y `docker compose up -d inspection-service`, o borrar la carpeta `servicios/ms3-inspecciones/datos/urbanas-prefectura` y reconstruir. Quedan las 64 oficiales, con los mismos totales, y el aviso «cada cabecera incluye sus parroquias urbanas».
- Las **intervenciones simuladas** aparecen en la línea de tiempo.
- La ciudadanía sigue viendo datos por cantón: en una parroquia pequeña, un conteo de 1 o 2 podría señalar una casa.

## Mapa base

Proveedor: **Stadia Maps**, estilos `alidade_smooth` (tema claro) y `alidade_smooth_dark` (tema oscuro). Condiciones consultadas el 13/12/2026; conviene revisarlas antes de cada entrega:

- El plan gratuito admite uso académico y no comercial, además de desarrollo y demostraciones (unas 200 000 teselas al mes).
- Desde `localhost` y `127.0.0.1` funciona sin clave.
- La atribución «© Stadia Maps © OpenMapTiles © OpenStreetMap» debe verse siempre.
- No se permite hacer de proxy ni guardar las teselas en caché: el navegador las pide directamente.

El estilo (según el tema, claro u oscuro) se elige en la pestaña «Mapa base» o en Ajustes. Son imágenes ya dibujadas, así que no se pueden apagar capas sueltas (calles, edificios, agua).

**Respaldo.** Si Stadia rechaza una sola petición (401 por dominio sin autorizar, 429 por límite agotado, o un error suyo) o fallan cuatro seguidas sin respuesta, el mapa pasa solo a OpenStreetMap, lo avisa y cambia la atribución. Stadia rechaza con una imagen de error que el navegador da por buena, así que se mira el estado de la respuesta; para poder verlo, las teselas se piden con CORS (`crossOrigin`). Un proveedor principal distinto tiene que enviar `Access-Control-Allow-Origin`; si no, se usa el respaldo. OpenStreetMap solo tiene versión clara: en el panel se le baja el color y, con las calles oscuras, se invierte. Se vuelve a probar con Stadia al entrar de nuevo al mapa o al cambiar entre claro y oscuro.

Fuentes: [preguntas frecuentes](https://stadiamaps.com/faqs/), [autenticación](https://docs.stadiamaps.com/authentication/), [precios](https://stadiamaps.com/pricing/), [atribución](https://docs.stadiamaps.com/attribution/). Se descartó CARTO porque desde el 25/09/2026 exige clave para sus teselas.

## Antes de publicar con un dominio propio (fase 6)

Fuera de `localhost` y `127.0.0.1` Stadia rechaza las peticiones hasta que se **registra la cuenta y se autoriza el dominio** en su panel. La autorización por dominio no necesita clave en el navegador.

Si algún día hiciera falta una clave:

- va solo en `.env` (en `.env.example`, con marcador); nunca en `config.json` ni en el repositorio;
- hay que saber que una clave usada por el navegador se ve en la URL de cada tesela, por lo que la autorización por dominio es preferible.

## Privacidad

El navegador pide las teselas directamente a Stadia Maps (o a OpenStreetMap, de respaldo), así que **ese proveedor ve la dirección IP** de quien usa el panel y la zona que está mirando. No recibe datos de AEDEX. Está recogido en la política de privacidad provisional de la app.

## Qué significa cada cosa

| Término | Dónde | Significado |
|---|---|---|
| Ovitrampa **positiva** | Alertas (`OVITRAMPA_POSITIVA`) | Una inspección que encontró huevos en la ovitrampa. |
| Ovitrampa **con focos** | Mapa y ficha del barrio | Una ovitrampa de la geobase simulada con al menos un foco en el periodo filtrado. |

No son el mismo recuento: el primero sale de las inspecciones reales del sistema y el segundo de `vectortrack_geolab`.

## Exportación CSV

«Radio de intervención» exporta las viviendas a 200 m de un foco (código, barrio, coordenadas y distancia). El archivo empieza con la leyenda **DATOS SIMULADOS**.

Con datos reales habría que revisar esta exportación antes de usarla: la ubicación de una vivienda es un dato personal y junto a un foco puede señalar a una familia. Habría que decidir quién puede exportar, registrar cada descarga, recortar columnas o precisión y fijar cuánto se conserva el archivo.
