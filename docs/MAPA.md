# Mapa del panel web

## Pantalla

El mapa ocupa todo lo que queda bajo la barra y lo demás flota encima:

- **Riel** a la derecha: Capas, Filtros, Herramientas, Leyenda y Acerca de los datos. Un panel a la vez; Capas se abre solo la primera visita. Las tres primeras pestañas del panel son Capas, Filtros y Mapa base.
- **Chip «SIMULADO»** y filtros activos, centrados en el espacio que dejan el panel, la ficha y el riel. El aviso completo está en «Acerca de los datos».
- **Leyenda compacta** abajo, con los contadores y la escala (la unidad una sola vez; cada tramo incluye su límite superior). Abajo a la izquierda, coordenadas y escala gráfica.
- En móvil, el riel va abajo y los paneles son una hoja inferior.

Distancias y áreas salen en las unidades elegidas en Ajustes; el CSV siempre en metros.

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

El navegador pide las teselas directamente a Stadia Maps (o a OpenStreetMap, de respaldo), así que **ese proveedor ve la dirección IP** de quien usa el panel y la zona que está mirando. No recibe datos de VectorTrack. Está recogido en la política de privacidad provisional de la app.

## Qué significa cada cosa

| Término | Dónde | Significado |
|---|---|---|
| Ovitrampa **positiva** | Alertas (`OVITRAMPA_POSITIVA`) | Una inspección que encontró huevos en la ovitrampa. |
| Ovitrampa **con focos** | Mapa y ficha del barrio | Una ovitrampa de la geobase simulada con al menos un foco en el periodo filtrado. |

No son el mismo recuento: el primero sale de las inspecciones reales del sistema y el segundo de `vectortrack_geolab`.

## Exportación CSV

«Radio de intervención» exporta las viviendas a 200 m de un foco (código, barrio, coordenadas y distancia). El archivo empieza con la leyenda **DATOS SIMULADOS**.

Con datos reales habría que revisar esta exportación antes de usarla: la ubicación de una vivienda es un dato personal y junto a un foco puede señalar a una familia. Habría que decidir quién puede exportar, registrar cada descarga, recortar columnas o precisión y fijar cuánto se conserva el archivo.
