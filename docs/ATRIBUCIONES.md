# Atribuciones y licencias de terceros

La [licencia MIT](../LICENSE) cubre el código propio de AEDEX. **No cambia la licencia de nada de lo que sigue**: quien reutilice el repositorio debe cumplir la de cada cosa. Detalle de las fuentes de datos, citas y límites en [fase5/FUENTES.md](fase5/FUENTES.md).

## Lo que está dentro del repositorio y no es MIT

| Qué | Dónde | Licencia | Atribución |
|---|---|---|---|
| Parroquias urbanas (26) | `servicios/ms3-inspecciones/datos/urbanas-prefectura/` | **La capa no declara licencia.** Se usa como información pública (LOTAIP 2023), sin permiso escrito. No reutilizar sin consultar a la fuente | Prefectura de El Oro (LOTAIP 2023) |
| Casos de dengue extraídos de las gacetas | `servicios/ms6-datos/datos/` | Información pública, **sin licencia explícita** | [Ministerio de Salud Pública del Ecuador](https://www.salud.gob.ec/gacetas-vectoriales/) |
| Límites de parroquias y cantones, también simplificados | `servicios/ms3-inspecciones/datos/parroquias.json.gz`, `servicios/ms2-etiquetas/src/cantones/limites.ts`, `web/public/relieve/cantones.json` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es) | Ministerio de Gobierno del Ecuador (CONALI), [Organización Territorial Parroquial](https://www.datosabiertos.gob.ec/dataset/organizacion-territorial-parroquial), 03/02/2026. Contornos simplificados para dibujar |
| Coordenadas de lugares públicos para la demostración | `servicios/ms2-etiquetas/src/demo/catalogo.ts` | [ODbL](https://www.openstreetmap.org/copyright) | © Colaboradores de OpenStreetMap |
| Relieve y sus derivados | `web/public/relieve/`, `movil/src/app/ui/curvas-trazos.ts` | Licencia de Copernicus DEM GLO-90: uso gratuito con este aviso | © DLR e.V. 2010-2014 y © Airbus Defence and Space GmbH 2014-2018, facilitado en el marco de COPERNICUS por la Unión Europea y la ESA; todos los derechos reservados |
| Logotipo de Google | `movil/src/assets/google.svg` | Marca de Google, solo para el botón «Continuar con Google» | Google |
| Logotipos de los diagramas de arquitectura (vía [svgl](https://svgl.app), [devicon](https://devicon.dev), [Azure Public Service Icons](https://learn.microsoft.com/azure/architecture/icons/), [Lucide](https://lucide.dev) y caddyserver.com) | `docs/img/arquitectura*.png` | Marcas de sus dueños, solo para identificar cada tecnología. Diagramas hechos con [stack-diagram](https://github.com/caru-ini/stack-diagram) | Sus respectivos dueños |

Las capturas de `docs/` muestran estos datos y, en algunas, mapas de [OpenStreetMap](https://www.openstreetmap.org/copyright) o [Stadia Maps](https://stadiamaps.com/) (© Stadia Maps © OpenMapTiles © OpenStreetMap).

## Datos que se descargan al ejecutar (no están en el repositorio)

| Fuente | Qué aporta | Licencia |
|---|---|---|
| [OpenDengue V1.4](https://opendengue.org) (Clarke et al. 2024, doi:10.1038/s41597-024-03120-7) | Casos históricos | El sitio dice CC BY 4.0; el registro de figshare no declara licencia |
| [Base del MSP publicada por OBSALUD](https://doi.org/10.5281/zenodo.24751583) | Casos por provincia y cantón | CC BY 4.0 en Zenodo |
| [Open-Meteo](https://open-meteo.com/) (Weather data by Open-Meteo.com) | Lluvia, temperatura y humedad | CC BY 4.0 |
| [NOAA Climate Prediction Center](https://www.cpc.ncep.noaa.gov/data/indices/) | Índice de El Niño | Dominio público |
| [INEC](https://www.ecuadorencifras.gob.ec/proyecciones-poblacionales/), proyecciones de población, revisión 2024 | Población para las tasas | Información pública |

## Mapas en línea

El panel pide las teselas a [Stadia Maps](https://stadiamaps.com/) (uso gratuito no comercial o académico) con OpenStreetMap de respaldo, y la app usa OpenStreetMap. La atribución se ve en el mapa. Condiciones en [MAPA.md](MAPA.md).

## Bibliotecas y tipografías

Se instalan al construir; cada una conserva su licencia.

| Parte | Principales |
|---|---|
| Panel y app | Angular, Ionic, Ionicons, Capacitor, Capawesome Google Sign-In, three.js (MIT); Leaflet (BSD-2); RxJS, Capacitor ML Kit (Apache 2.0); ZXing (Apache 2.0 y MIT); idb (ISC); tslib (0BSD); Google ML Kit (sus propios términos) |
| Tipografías | Geologica e Instrument Sans (SIL Open Font License 1.1) |
| Servicios Node.js | NestJS y sus dependencias, en general MIT, ISC, BSD o Apache 2.0. `sharp` usa `libvips`, que es **LGPL 3.0 o posterior** y se usa como biblioteca sin modificar |
| Servicios Java | Spring Boot, Flyway y Commons Codec (Apache 2.0); controlador de PostgreSQL (BSD-2); java-otp (MIT) |
| Servicio Go | golang-jwt (MIT); go-redis y `golang.org/x/text` (BSD); controlador de MongoDB (Apache 2.0); yaml.v3 (MIT y Apache 2.0) |
| Servicio Python | FastAPI, PyJWT y redis-py (MIT); uvicorn, scikit-learn, pandas, joblib y httpx (BSD); NumPy (BSD y otras permisivas); pymongo (Apache 2.0) |

Las bases de datos se ejecutan desde sus imágenes oficiales y no forman parte del repositorio. MongoDB (SSPL) y las versiones recientes de Redis (RSAL o SSPL) no son MIT: hay que revisarlo antes de ofrecer el sistema como servicio.
