# Mapa del panel web

## Pantalla

Responde «¿dónde hay que actuar hoy?». La provincia se abre en relieve 3D (o en plano, con «Ver en plano» o si el equipo no puede con el 3D); al entrar en un cantón se ven las calles, los barrios y las ovitrampas. El mapa ocupa todo lo que queda junto al menú y lo demás flota encima:

- **Panel de prioridades** a la izquierda, abierto al entrar: la respuesta en el título y la lista de lugares por atender. En el mismo sitio se abren los demás paneles, uno a la vez.
- **Riel** a la derecha: Prioridades, Capas, Filtros, Herramientas, Leyenda y Acerca de los datos. Capas, Filtros y Mapa base comparten panel, con pestañas.
- **Arriba a la derecha:** «Ocultar paneles» (Alt + P), «Ver en plano» o «Ver en 3D» y «Modo sala», que recorre las prioridades para presentarlas.
- **«SIMULADO»**, los avisos y los filtros activos, arriba, en el espacio que dejan los paneles. El aviso completo está en «Acerca de los datos».
- **Semanas y leyenda** abajo, en un panel que también se pliega: barra de semanas, contadores y escala de color, con «Sin datos» rayado. En las calles hay además una escala gráfica; en el relieve, la altura del punto señalado. No se muestran latitud ni longitud.
- En pantallas estrechas, el riel va abajo y los paneles son una hoja inferior.

**Símbolos.** En el relieve, cada columna es una ovitrampa con huevos y su altura es la cantidad; el color del cantón dice qué parte de sus ovitrampas leídas tenía huevos. En las calles, un marcador con la cifra de huevos y el color de su gravedad; las ovitrampas sin huevos, sin lectura o sin lectura conocida son puntos pequeños distintos entre sí. Los cortes de gravedad son los de las alertas.

Distancias y áreas salen en las unidades elegidas en Ajustes; el CSV siempre en metros.

## Parroquias

- **Selector** junto al de cantón. La lista pone primero la cabecera, con sus parroquias urbanas debajo, y después las rurales. Un nombre repetido lleva su cantón: «Bellamaría (Balsas)».
- **Contornos** al entrar en un cantón: línea continua para las oficiales y discontinua para las urbanas.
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

Si Stadia falla cuatro veces seguidas, el mapa pasa a OpenStreetMap estándar y lo avisa.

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
