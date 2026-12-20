# Datos de demostración

Zonas, ovitrampas, inspecciones y reportes ciudadanos **simulados** de la provincia de El Oro, con fechas relativas a la semana actual y coherentes con el pronóstico real de `ml-service`. Sirven para mostrar el panel y la app; no describen la situación real de ningún lugar.

## Comandos

Desde la raíz, con el stack levantado (`docker compose up -d --build`) y la cuenta `tecnico.demo` ya creada (`scripts/demo-inspeccion.ps1`). El script no lee `.env`, no crea cuentas y no imprime contraseñas, tokens ni firmas.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 resembrar
```

### Contraseña de `tecnico.demo`

`sembrar` y `resembrar` la necesitan; `estado` y `borrar`, no. El script la toma de la variable de entorno `DEMO_TECNICO_CLAVE` de tu sesión y, si no existe, la pide sin mostrarla. No es un parámetro, no se imprime y no se escribe en ningún archivo.

Para no repetirla en cada siembra, defínela en la sesión así; el historial guarda esta línea, no la contraseña:

```powershell
$env:DEMO_TECNICO_CLAVE = (New-Object Net.NetworkCredential('', (Read-Host -AsSecureString 'Contraseña de tecnico.demo'))).Password
```

Dura lo que la ventana de PowerShell. Para quitarla antes: `Remove-Item Env:DEMO_TECNICO_CLAVE`. No la escribas directamente en un comando ni la pongas en `.env`.

| Acción | Qué hace |
|---|---|
| `sembrar` / `resembrar` | Lo mismo: sustituyen todo el lote, con la semana actual como la más reciente. Repetir no duplica. |
| `estado` | Cuántos registros del lote hay y cuántas inspecciones hechas a mano sobre ovitrampas de demostración. |
| `borrar` | Quita solo lo marcado con el lote y devuelve la geobase a la de Machala. |

**Antes de la defensa:** resiembra **el mismo día** (la semana cambia el domingo a las 00:00, hora de Ecuador) y **sin el panel abierto ante el público**, porque cada siembra vuelve a crear las alertas y las emite en vivo.

## Cómo se marca y se borra

Todo lo sembrado lleva `lote: 'datos-demo'` además de la marca de simulado de su servicio, y el borrado filtra **solo por el lote**. `simulado: true` no basta: hay reportes de prueba anteriores que también la llevan y se conservan.

| Servicio | Marca |
|---|---|
| tag-service (PostgreSQL) | columna `lote` en `zona` y `objeto_campo` (las etiquetas se borran con su objeto) |
| inspection-service | `simulado` y `lote` en `trampas`, `inspecciones`, `reportes_ciudadanos`, metadatos de GridFS y auditoría |
| geobase `vectortrack_geolab` | `source: 'SIMULADO'`, `canton` y `lote` |
| notification-service | `lote` en `alertas` y `positivas` (no sale por la API) |
| epi-service | `origen: 'SIMULADO'` y `lote` en `conteos_huevos` y `zonas` |

Cada servicio limpia **su** base. El lote viaja como campo opcional en `zona.updated`, `tag.registered` e `inspection.created`, y el borrado llega a notification y epi con el evento `demo.borrado`. Nunca se tocan los datos reales (MSP, clima, ONI, pronóstico) ni los volúmenes Docker.

## Qué se siembra

| Grupo | Cantones (zonas, ovitrampas) | Factor de IPO |
|---|---|---|
| Costa | Machala (5, 25), Huaquillas, Santa Rosa y Pasaje (2, 10 cada uno), El Guabo (1, 6), Arenillas (1, 6) | 1,3 a 0,9 |
| Zona alta | Piñas, Portovelo, Zaruma (1, 4 cada uno) | 0,35 a 0,25 |
| Sin lecturas | Balsas, Marcabelí (1, 2 cada uno) | — |
| Solo en el selector | Atahualpa, Chilla, Las Lajas | — |

En total 18 zonas y 83 ovitrampas, con 12 semanas de lecturas y reportes (la actual y las 11 anteriores), para que el gráfico de focos y huevos del panel no empiece en cero. Una zona de la costa (Santa Rosa Sur) queda sin lecturas en la semana actual, la cobertura de la semana es parcial y entre 1 y 4 zonas acumulan reincidencia, ninguna de la zona alta.

### Del pronóstico al IPO (supuesto, no calibrado)

`ml-service` calcula el riesgo solo por **provincia**. El generador lo lee sin cambiarlo y lo reparte así:

`IPO = base de la semana × casos de la semana / media de las 12 × factor del cantón × variación de la zona`

Bases por nivel: BAJO 7 %, MEDIO 18 %, ALTO 36 %, MUY_ALTO 55 %. La **base de la semana** se interpola para no saltar al doble al cambiar de nivel: cada nivel vale su base en el centro de su banda de tasa (bandas de `cortesRiesgo`) y entre dos centros se interpola según los casos estimados. La tasa se acota a la banda del nivel que dio `ml-service`, que puede haberlo frenado con el canal endémico. La tasa por 100.000 se deduce de los puntos del pronóstico que traen casos y tasa.

El factor de casos se acota a ±25 % y la variación a ±15 %; las tres zonas de foco suben un 50 % y fuera de ellas hay como mucho 2 ovitrampas positivas por zona. Es una regla para que la demostración sea coherente, no un modelo epidemiológico.

**Semanas de historia.** Para las semanas que el pronóstico no cubre se usan los **casos observados** que entrega `ml-service`, con el nivel que dan los cortes (ahí no se aplica el canal endémico), y el script lo avisa. Si tampoco hay observados, se usa la semana más cercana. El resumen provincial puede decir «MEDIO, SUBE» aunque algunas semanas salgan ALTO: es lo que entrega `ml-service`. Si `ml-service` no responde, la siembra aborta sin borrar las inspecciones anteriores.

La generación usa una semilla fija: con la misma semana y el mismo pronóstico salen los mismos datos.

## Privacidad

- Las coordenadas de las ovitrampas son de parques, plazas y cruces de calles de [OpenStreetMap](https://www.openstreetmap.org/copyright) (© colaboradores de OpenStreetMap, ODbL), guardadas con su id en `servicios/ms2-etiquetas/src/demo/catalogo.ts`. Las zonas son rectángulos aproximados, no límites oficiales.
- Las **300 viviendas de Machala son puntos al azar**, no casas ni direcciones reales. En los demás cantones no hay capa de viviendas.
- Los reportes llevan coordenadas de 3 decimales (unos 100 m) y ciudadanos ficticios `sim-ciudadano-NN`, que no son cuentas.

## Reglas del sistema

La API rechaza inspecciones de más de 7 días y no admite la marca de simulado, así que el generador las inserta directamente en la base de inspection-service. Antes aplica las mismas comprobaciones: firma HMAC de cada ovitrampa contra tag-service, trampa activa, geocerca de 30 m con la misma consulta `$geoNear` y hora nunca futura. El evento se publica por el camino normal. Los reportes también van directos: no gastan ni cambian los límites de uso. Las inspecciones de Machala son de `tecnico.demo` (para «Mis números»); las demás, de ids de técnico ficticios.

## Fotos

Van en `datos-demo/fotos/`; nombres y formato en [su README](../datos-demo/fotos/README.md). Mientras falten, se usan marcadores rotulados. Todas pasan por la misma limpieza que las fotos de la API (re-codificadas a JPEG, sin EXIF).

## Datos previos que se conservan

Zona demo, `OV-DEMO` y las inspecciones, alertas y reportes de pruebas anteriores **no llevan el lote** y el borrado no los alcanza. **«Zona demo» aparece con IPO 100 % en las semanas 49 y 50** porque tiene una sola ovitrampa; no aparece en la semana actual. Si algún día hay que borrarlos, se hará solo con confirmación explícita y tras una copia de seguridad.

## Limitaciones

- **El pronóstico termina en la semana 52 de 2026.** Para una defensa en enero hay que actualizar antes los datos reales y el pronóstico.
- Una inspección hecha a mano sobre una ovitrampa de demostración no lleva la marca y no se borra; `estado` y `borrar` avisan cuántas hay.
- `node dist/geolab/sembrar.js` devuelve la geobase a solo Machala con sus fechas fijas; se corrige con `resembrar`.
- Las fotos de inspección guardadas antes de este cambio conservan sus metadatos: las inspecciones no se corrigen ni se reescriben.
- Un domingo temprano la semana actual tiene pocas horas, y todas las lecturas de esa semana caen en ellas.
- notification-service borra a los 30 días su registro de ovitrampas positivas (índice TTL): justo después de sembrar hay más registros que unos minutos más tarde. Las alertas ya creadas no cambian.
- El ranking, la cobertura y la participación solo dejan elegir la semana actual y las 4 anteriores; las 12 semanas se ven en el gráfico de focos y huevos.
- La tarjeta «Cobertura de ovitrampas» de arriba sigue la semana elegida en la tarjeta de cobertura de abajo.
- Sin `PARTICIPACION_HMAC_SECRET` en `.env`, la participación se calcula desde MongoDB (cifras correctas, sin HyperLogLog), y la tarjeta del panel dice «Redis no responde» aunque Redis esté bien: conviene definirla antes de la defensa.
- En el panel, la participación ciudadana es siempre de toda la provincia; la semana de los indicadores se calcula con toda la provincia aunque se filtre por cantón.
