# Parroquias de El Oro

Genera `servicios/ms3-inspecciones/datos/parroquias.json.gz`: las 64 parroquias de los 14 cantones.

## Fuente y licencia

- **Organización Territorial Parroquial**, Ministerio de Gobierno del Ecuador (Dirección de Límites Territoriales Internos, CONALI), edición 03.02.2026.
- Ficha: <https://www.datosabiertos.gob.ec/dataset/organizacion-territorial-parroquial>
- Licencia: **CC BY 4.0**, según los metadatos oficiales (`mdg_otpr_pm_2026.ods`, documento `MDG_OTPR_PM-2026_v2`).
- Cita que se muestra: «Límites: Ministerio de Gobierno del Ecuador (CONALI), Organización Territorial Parroquial,
  03/02/2026, CC BY 4.0. Contornos simplificados para dibujar».
- El 23/12/2026 era la edición más reciente del portal. El paquete `geoecu`, de un tercero, menciona otra del 17/07/2026
  y una cita con fechas de sesiones del CONALI; ninguna de las dos aparece en una fuente oficial y no se usan.
- Archivo usado: `organizacion-territorial-parroquial-03.02.2026.7z`, 61 312 634 bytes, SHA-256
  `a24bc23db1d3c6f6f8a7525472f0e07d015b8b28253cee50ba295fc970bfd1ca`. Descargado el 23/12/2026.

Aviso: el [trámite de entrega del trazado](https://www.gob.ec/mdg/tramites/entrega-trazado-limites-territoriales-internos-organizacion-territorial)
del mismo ministerio dice que publicar el trazado requiere autorización expresa del CONALI, y a la vez remite al portal
de datos abiertos, que no pone esa condición. El archivo de aquí es el del portal.

## Cómo repetirlo

1. Descargar el `.7z` de la ficha y descomprimirlo en una carpeta fuera del repositorio
   (`C:\Windows\System32\tar.exe -xf archivo.7z`).
2. Desde la raíz, en Git Bash:

```sh
sh scripts/parroquias/recortar.sh "<carpeta con ORGANIZACION_TERRITORIAL_PARROQUIAL.shp>"
```

## Qué hace

- Se queda con la provincia 07 y **no rehace ninguna geometría**: pasa de UTM 17S a longitud y latitud (WGS 84) y
  redondea a 6 decimales. Si al redondear cambiara el área de una parroquia, se detiene.
- `geometria` es la oficial (415 538 vértices); es la que usan las consultas de MongoDB.
- `geometria_mapa` es una copia simplificada (12 961 vértices) **solo para dibujar**.
- Las parroquias urbanas vienen dentro de la cabecera cantonal (`cabecera: true`), como en la fuente.
- Se repiten nombres entre cantones (Bellamaría está en Balsas y en Santa Rosa): una parroquia se identifica por su
  `codigo` oficial, no por el nombre.

## Cantones

`cantones.py` une las parroquias de cada cantón y escribe los contornos del panel (`web/public/relieve/cantones.json`) y las
14 zonas de respaldo de tag-service (`servicios/ms2-etiquetas/src/cantones/limites.ts`):

```sh
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/r" -w /tmp python:3.12-slim sh -c \
  "pip install -q shapely==2.1.2 numpy==2.3.5 && python -I /r/scripts/parroquias/cantones.py /r"
```

## Parroquias urbanas (aparte)

`urbanas.py` escribe `servicios/ms3-inspecciones/datos/urbanas-prefectura/parroquias-urbanas.json.gz` con las 26 parroquias
urbanas de los seis cantones que tienen más de una.

- **Fuente:** [Prefectura de El Oro](https://services3.arcgis.com/i1nLxk851AxyHfXr/arcgis/rest/services/Cantones_y_Parroquias_de_El_Oro/FeatureServer/1),
  capa «Parroquias», publicada el 18/11/2026 y descargada el 23/12/2026. **No declara licencia.**
- **Base de uso:** información pública (LOTAIP 2023), citando la fuente. Detalle en [FUENTES.md](../../docs/fase5/FUENTES.md).
- **Para quitarlas:** `PARROQUIAS_URBANAS=no`, o borrar la carpeta `urbanas-prefectura`. Las 64 oficiales no dependen de ella.
- Se compararon con los [resultados del CNE de 2023](https://app01.cne.gob.ec/Resultados2023/): mismas 84 parroquias, con
  los mismos nombres, códigos y tipo. Las diferencias de forma van en el campo `nota`. Del CNE no se guardó ninguna forma.
