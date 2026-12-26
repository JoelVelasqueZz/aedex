# Datos de demostración

Zonas, ovitrampas, inspecciones y reportes ciudadanos **simulados** de la provincia de El Oro, con 12 semanas de historia que terminan en la fecha que se elija, coherentes con el pronóstico real de `ml-service` y la lluvia real de `datos-service`. Sirven para mostrar el panel y la app; no describen la situación real de ningún lugar.

## Comandos

Desde la raíz, con el stack levantado (`docker compose up -d --build`) y la cuenta `tecnico.demo` ya creada (`scripts/demo-inspeccion.ps1`). El script no lee `.env`, no crea cuentas y no imprime contraseñas, tokens ni firmas.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 resembrar
```

Antes de borrar nada enseña **qué va a borrar, base por base, y qué se conserva**, y espera a que se escriba `SI` en mayúsculas. Con cualquier otra respuesta sale sin cambiar nada.

### Fecha final

```powershell
powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 simular -FechaFin 2027-01-15
```

- `-FechaFin AAAA-MM-DD` dice qué día terminan los datos. Sin ella, hoy.
- **Una fecha que aún no llega solo se puede `simular`**: enseña cuántas lecturas, focos e intervenciones saldrían, sin escribir nada. `resembrar` la rechaza, porque el panel y la app usan el reloj real y mostrarían lecturas del futuro.
- **Repetible:** el pronóstico y la lluvia usados se guardan en `datos-demo/entradas/<fecha>.json`. Con la misma fecha y el mismo archivo salen las mismas lecturas; se comprueba con la **huella** que imprime el script. `-ActualizarEntradas` los vuelve a pedir (y entonces la huella puede cambiar). Los de una fecha futura no se guardan: ese día habrá datos más recientes.

### Contraseña de `tecnico.demo`

`sembrar` y `resembrar` la necesitan; las demás, no. El script la toma de la variable de entorno `DEMO_TECNICO_CLAVE` de tu sesión y, si no existe, la pide sin mostrarla. No es un parámetro, no se imprime y no se escribe en ningún archivo.

Para no repetirla en cada siembra, defínela en la sesión así; el historial guarda esta línea, no la contraseña:

```powershell
$env:DEMO_TECNICO_CLAVE = (New-Object Net.NetworkCredential('', (Read-Host -AsSecureString 'Contraseña de tecnico.demo'))).Password
```

Dura lo que la ventana de PowerShell. Para quitarla antes: `Remove-Item Env:DEMO_TECNICO_CLAVE`. No la escribas directamente en un comando ni la pongas en `.env`.

| Acción | Qué hace |
|---|---|
| `sembrar` / `resembrar` | Lo mismo: sustituyen todo el lote, tras enseñar lo que se borra y pedir `SI`. Repetir no duplica. |
| `simular` | Lo que saldría con esa fecha, sin escribir nada. No pide contraseña. |
| `verificar` | Comprueba que los números coinciden (abajo). También se ejecuta sola al terminar la siembra. |
| `estado` | Cuántos registros del lote hay y cuántas inspecciones hechas a mano sobre ovitrampas de demostración. |
| `borrar` | Quita solo lo marcado con el lote (también pide `SI`) y devuelve la geobase a la de Machala. |

**Antes de la defensa:** resiembra **el día anterior**, no el mismo día, para tener margen si algo falla. Hazlo **sin el panel abierto ante el público**, porque cada siembra vuelve a crear las alertas y las emite en vivo. La semana cambia el domingo a las 00:00 (hora de Ecuador): si la defensa es un domingo, la semana en curso saldría sin lecturas.

**En producción**, comprobar que solo cambió lo simulado, con una copia hecha antes (`respaldo.sh`):

```bash
bash scripts/huella-datos.sh > ~/antes.txt
bash scripts/datos-demo.sh resembrar
bash scripts/huella-datos.sh > ~/despues.txt
bash scripts/huella-datos.sh comparar ~/antes.txt ~/despues.txt
```

Compara registro por registro y falla si falta o cambia algo hecho a mano, un dato real o cualquier etiqueta QR. Lo que sí vuelve a su estado original es lo simulado: una ovitrampa de demostración movida o retirada a mano, y los reportes simulados con sus revisiones.

### Que los números coincidan

`verificar` compara, y si algo no cuadra termina con error y dice dónde:

- focos del mapa, inspecciones con huevos y alertas de ovitrampa positiva;
- inspecciones de inspection-service y conteos de epi-service, también por zona y semana;
- sumas de parroquia, cantón y provincia, y que las urbanas nunca sumen más que su cabecera;
- que cada ovitrampa esté en una parroquia de su cantón, cada reporte en el cantón que dice y haya lecturas en los 14;
- que no haya fechas futuras y que todo lo sembrado lleve su marca;
- que los reportes anulados no cuenten (el total más los anulados es lo guardado) ni conserven foto.

Lo hecho a mano (sin lote) se cuenta aparte. epi-service guarda sus indicadores 5 minutos: si el panel estaba abierto mientras se sembraba, conviene esperar ese tiempo y repetir.

## Cómo se marca y se borra

Todo lo sembrado lleva `lote: 'datos-demo'` además de la marca de simulado de su servicio, y el borrado filtra **solo por el lote**. `simulado: true` no basta: hay reportes de prueba anteriores que también la llevan y se conservan.

| Servicio | Marca |
|---|---|
| tag-service (PostgreSQL) | columna `lote` en `zona` y `objeto_campo` (las etiquetas se borran con su objeto) |
| inspection-service | `simulado` y `lote` en `trampas`, `inspecciones`, `reportes_ciudadanos`, metadatos de GridFS y auditoría |
| geobase `vectortrack_geolab` | `source: 'SIMULADO'`, `canton` y `lote`; también en `intervenciones` |
| notification-service | `lote` en `alertas` y `positivas` (no sale por la API) |
| epi-service | `origen: 'SIMULADO'` y `lote` en `conteos_huevos` y `zonas` |

Cada servicio limpia **su** base. El lote viaja como campo opcional en `zona.updated`, `tag.registered` e `inspection.created`, y el borrado llega a notification y epi con el evento `demo.borrado`. Nunca se tocan los datos reales (MSP, clima, ONI, pronóstico) ni los volúmenes Docker.

## Qué se siembra

| Cantón | Zonas | Ovitrampas | Parroquias con ovitrampas |
|---|---|---|---|
| Machala | 9 | 41 | Cabecera (38, en 7 urbanas), El Retiro (3) |
| Huaquillas | 5 | 21 | Cabecera (21, en 5 urbanas) |
| Santa Rosa | 3 | 13 | Cabecera (10), Bellamaría (3) |
| Pasaje | 2 | 10 | Cabecera (10) |
| El Guabo | 2 | 10 | Cabecera (6), Barbones (4) |
| Arenillas | 2 | 10 | Cabecera (6), Palmales (4) |
| Piñas | 2 | 10 | Cabecera (7), Moromoro (3) |
| Portovelo | 2 | 10 | Cabecera (7), Curtincapa (3) |
| Zaruma | 2 | 10 | Cabecera (7), Huertas (3) |
| Balsas | 2 | 10 | Cabecera (7), Bellamaría (3) |
| Marcabelí | 1 | 10 | Cabecera (10) |
| Atahualpa | 2 | 10 | Paccha, cabecera (8), Ayapamba (2) |
| Chilla | 1 | 10 | Cabecera (10) |
| Las Lajas | 2 | 10 | La Victoria, cabecera (7), La Libertad (3) |

En total **37 zonas y 185 ovitrampas en los 14 cantones**, con 12 semanas de lecturas y reportes (unas 1.920 inspecciones, 86 reportes y 8 intervenciones). Las 83 ovitrampas que ya existían conservan su identificador, su nombre y su QR: las nuevas se añaden al final del catálogo (`ms2-etiquetas/src/demo/catalogo.ts`), y una prueba falla si alguna de las antiguas cambia.

### La historia

| Qué influye | Regla (`ms3-inspecciones/src/demo/`) |
|---|---|
| Riesgo | El pronóstico provincial de `ml-service`, repartido como se explica abajo. |
| Altura | Factor `1,2 × e^−(metros/1100)^1,3`: 1,2 junto al mar, la mitad cerca de los 800 m y casi nada en Chilla (unos 2.460 m). Altura de cada zona según el relieve del panel (Copernicus DEM). |
| Lluvia | La lluvia real de 2 y 3 semanas antes, comparada con la media de las 12 semanas; mueve el resultado ±25 %. También decide cuántas ovitrampas aparecen secas. |
| Intervenciones | 8, en sábado: eliminación de criaderos, larvicida o visita casa a casa. La semana siguiente quedan en el 45 %, luego 25 %, 30 % y 50 %, y rebotan hasta cerca del 85 %, sin volver a lo de antes. |
| Imperfecciones | Un 6 % de las zonas se queda sin visita alguna semana, no se visitan todas las ovitrampas, un 7 % de las lecturas se envía días después, hay trampas secas y un conteo muy alto en Barbones (El Guabo) que convendría revisar. |

Con los datos del 23/12/2026 tenían huevos entre el 22 % y el 31 % de las lecturas en la costa, cerca del 7 % en Zaruma, el 5 % en Atahualpa y el 2 % en Chilla. Santa Rosa Sur queda sin lecturas en la semana actual.

Las intervenciones son **simuladas**: viven en `vectortrack_geolab.intervenciones`, cuyo validador solo admite `source: 'SIMULADO'`, y en el panel (Mapa y Resumen) salen marcadas como simuladas. La app no las muestra.

### Del pronóstico al IPO (supuesto, no calibrado)

`ml-service` calcula el riesgo solo por **provincia**. El generador lo lee sin cambiarlo y lo reparte así:

`IPO = base de la semana × casos de la semana / media de las 12 × lluvia × altura × intervención × variación de la zona`

Bases por nivel: BAJO 7 %, MEDIO 18 %, ALTO 36 %, MUY_ALTO 55 %. La **base de la semana** se interpola para no saltar al doble al cambiar de nivel: cada nivel vale su base en el centro de su banda de tasa (bandas de `cortesRiesgo`) y entre dos centros se interpola según los casos estimados. La tasa se acota a la banda del nivel que dio `ml-service`, que puede haberlo frenado con el canal endémico. La tasa por 100.000 se deduce de los puntos del pronóstico que traen casos y tasa.

Los factores de casos y de lluvia se acotan a ±25 % y la variación a ±15 %; las tres zonas de foco suben un 50 % y fuera de ellas hay como mucho 2 ovitrampas positivas por zona. Es una regla para que la demostración sea coherente, no un modelo epidemiológico.

**Semanas de historia.** Para las semanas que el pronóstico no cubre se usan los **casos observados** que entrega `ml-service`, con el nivel que dan los cortes (ahí no se aplica el canal endémico), y el script lo avisa. Si tampoco hay observados, se usa la semana más cercana. El resumen provincial puede decir «MEDIO, SUBE» aunque algunas semanas salgan ALTO: es lo que entrega `ml-service`. Si `ml-service` no responde, la siembra aborta sin borrar las inspecciones anteriores.

La generación usa una semilla fija: con la misma fecha final y las mismas entradas salen los mismos datos.

## Privacidad

- Las coordenadas de las ovitrampas son de parques, plazas y cruces de calles de [OpenStreetMap](https://www.openstreetmap.org/copyright) (© colaboradores de OpenStreetMap, ODbL), guardadas con su id en `servicios/ms2-etiquetas/src/demo/catalogo.ts`. Las zonas son rectángulos aproximados, no límites oficiales; los contornos de cantón y parroquia sí lo son ([FUENTES.md](fase5/FUENTES.md#límites-cantonales-y-parroquiales)).
- Las **300 viviendas de Machala son puntos al azar**, no casas ni direcciones reales. En los demás cantones no hay capa de viviendas.
- Los reportes llevan coordenadas de 3 decimales (unos 100 m) y ciudadanos ficticios `sim-ciudadano-NN`, que no son cuentas.

## Reglas del sistema

La API rechaza inspecciones de más de 7 días y no admite la marca de simulado, así que el generador las inserta directamente en la base de inspection-service. Antes aplica las mismas comprobaciones: firma HMAC de cada ovitrampa contra tag-service, trampa activa, geocerca de 30 m con la misma consulta `$geoNear` y hora nunca futura. El evento se publica por el camino normal. Los reportes también van directos: no gastan ni cambian los límites de uso. Las inspecciones de Machala son de `tecnico.demo` (para «Mis números»); las demás, de ids de técnico ficticios.

## Fotos

Van en `datos-demo/fotos/`; nombres y formato en [su README](../datos-demo/fotos/README.md). Mientras falten, se usan marcadores rotulados. Todas pasan por la misma limpieza que las fotos de la API (re-codificadas a JPEG, sin EXIF).

## Datos previos que se conservan

Zona demo, `OV-DEMO` y las inspecciones, alertas y reportes de pruebas anteriores **no llevan el lote** y el borrado no los alcanza. **«Zona demo» aparece con IPO 100 % en las semanas 49 y 50** porque tiene una sola ovitrampa; no aparece en la semana actual. Si algún día hay que borrarlos, se hará solo con confirmación explícita y tras una copia de seguridad.

## Limitaciones

- **El pronóstico llega a la semana 3 de 2027** (hasta el 23 de enero). Con una fecha posterior el script avisa y usa la semana más cercana: conviene actualizar antes los datos reales y el pronóstico.
- La lluvia es **de toda la provincia**, no por cantón. Si falta la de una semana reciente, se usa el promedio de esa semana en otros años y el script lo avisa.
- Una inspección hecha a mano sobre una ovitrampa de demostración no lleva la marca y no se borra; `estado` y `borrar` avisan cuántas hay.
- `node dist/geolab/sembrar.js` devuelve la geobase a solo Machala con sus fechas fijas; se corrige con `resembrar`.
- Las fotos de inspección guardadas antes de este cambio conservan sus metadatos: las inspecciones no se corrigen ni se reescriben.
- Un domingo temprano la semana actual tiene pocas horas, y todas las lecturas de esa semana caen en ellas.
- notification-service borra a los 30 días su registro de ovitrampas positivas (índice TTL): justo después de sembrar hay más registros que unos minutos más tarde. Las alertas ya creadas no cambian.
- El ranking, la cobertura y la participación solo dejan elegir la semana actual y las 4 anteriores; las 12 semanas se ven en el gráfico de focos y huevos.
- La tarjeta «Cobertura de ovitrampas» de arriba sigue la semana elegida en la tarjeta de cobertura de abajo.
- Sin `PARTICIPACION_HMAC_SECRET` en `.env`, la participación se calcula desde MongoDB (cifras correctas, sin HyperLogLog), y la tarjeta del panel dice «Redis no responde» aunque Redis esté bien: conviene definirla antes de la defensa.
- En el panel, la participación ciudadana es siempre de toda la provincia; la semana de los indicadores se calcula con toda la provincia aunque se filtre por cantón.
