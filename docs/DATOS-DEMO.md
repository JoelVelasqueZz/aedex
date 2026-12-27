# Datos de demostración

Zonas, ovitrampas, inspecciones y reportes ciudadanos **simulados** de la provincia de El Oro, con 17 semanas de historia que terminan en la fecha que se elija, hechos por 50 personas inventadas y coherentes con el pronóstico real de `ml-service` y la lluvia real de `datos-service`. Sirven para mostrar el panel y la app; no describen la situación real de ningún lugar.

## Comandos

Desde la raíz, con el stack levantado (`docker compose up -d --build`), las 22 fotos en `datos-demo/fotos` y las tres claves en `.env` (abajo). El script crea las cuentas que falten y no imprime contraseñas, tokens ni firmas.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 resembrar
```

Antes de borrar nada enseña **qué va a borrar, base por base, y qué se conserva**, y espera a que se escriba `SI` en mayúsculas. Con cualquier otra respuesta sale sin cambiar nada. Si falta una foto o una clave, se detiene antes de preguntar.

### Fecha final

```powershell
powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 simular -FechaFin 2027-01-15
```

- `-FechaFin AAAA-MM-DD` dice qué día terminan los datos. Sin ella, hoy.
- **Una fecha que aún no llega solo se puede `simular`**: enseña cuántas lecturas, focos e intervenciones saldrían, sin escribir nada. `resembrar` la rechaza, porque el panel y la app usan el reloj real y mostrarían lecturas del futuro.
- **Repetible:** el pronóstico y la lluvia usados se guardan en `datos-demo/entradas/<fecha>.json`. Con la misma fecha y el mismo archivo salen las mismas lecturas; se comprueba con la **huella** que imprime el script. `-ActualizarEntradas` los vuelve a pedir (y entonces la huella puede cambiar). Los de una fecha futura no se guardan: ese día habrá datos más recientes.

La última visita es del día laborable anterior a la fecha final. Conviene **de miércoles a sábado**: en domingo o lunes la semana en curso sale sin visitas.

### Las 50 cuentas inventadas

2 de supervisión, 8 técnicos y 40 de ciudadanía, con correos `@example.com` (`scripts/personas-demo.json`). Las crea `scripts/cuentas-demo.ps1`, que llama el propio `datos-demo.ps1`, con la API de administración; después les pone en `auth_db` una fecha de alta anterior a su primera actividad. Resembrar no las duplica.

Las claves se escriben **solo en `.env`**, una por rol y de 8 a 72 caracteres: `DEMO_CLAVE_SUPERVISORES`, `DEMO_CLAVE_TECNICOS` y `DEMO_CLAVE_CIUDADANOS`. Se ponen al crear las cuentas: cambiarlas después en `.env` no cambia las cuentas. En producción van otras distintas, en el `.env` de la VM y de 12 caracteres como mínimo.

| Acción | Qué hace |
|---|---|
| `sembrar` / `resembrar` | Lo mismo: sustituyen todo el lote, tras enseñar lo que se borra y pedir `SI`. Repetir no duplica. |
| `simular` | Lo que saldría con esa fecha, sin escribir nada en las bases. Dice también la carga de cada técnico. |
| `verificar` | Comprueba que los números coinciden (abajo). También se ejecuta sola al terminar la siembra. |
| `estado` | Cuántos registros del lote hay y cuántas inspecciones hechas a mano sobre ovitrampas de demostración. |
| `borrar` | Quita solo lo marcado con el lote (también pide `SI`) y devuelve la geobase a la de Machala. |

**Antes de la defensa:** resiembra **el día anterior**, no el mismo día, para tener margen si algo falla. Hazlo **sin el panel abierto ante el público**, porque cada siembra vuelve a crear las alertas y las emite en vivo. La semana cambia el domingo a las 00:00 (hora de Ecuador): si la defensa es un domingo, la semana en curso saldría sin lecturas.

**En producción** se usa `scripts/datos-demo.sh`, que hace lo mismo que el `.ps1` salvo `simular`. Los pasos, con la copia previa y la comprobación de que solo cambió lo simulado, están en [DESPLIEGUE.md](DESPLIEGUE.md#repetir-la-carga-el-día-antes-de-la-defensa).

`huella-datos.sh comparar` mira registro por registro y falla si falta o cambia algo hecho a mano, un dato real o cualquier etiqueta QR. Lo que sí vuelve a su estado original es lo simulado: una ovitrampa de demostración movida o retirada a mano, y los reportes simulados con sus revisiones.

### Que los números coincidan

`verificar` compara, y si algo no cuadra termina con error y dice dónde:

- focos del mapa, inspecciones con huevos y alertas de ovitrampa positiva;
- inspecciones de inspection-service y conteos de epi-service, también por zona y semana;
- sumas de parroquia, cantón y provincia, y que las urbanas nunca sumen más que su cabecera;
- que cada ovitrampa esté en una parroquia de su cantón, cada reporte en el cantón que dice y haya lecturas en los 14;
- que no haya fechas futuras y que todo lo sembrado lleve su marca;
- que las visitas sean de lunes a viernes, en horario laboral y sin feriados, y ninguna anterior a la instalación;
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

Las cuentas no llevan lote: se reconocen por `@example.com`, y `borrar` no las quita. Cada servicio limpia **su** base. El lote viaja como campo opcional en `zona.updated`, `tag.registered` e `inspection.created`, y el borrado llega a notification y epi con el evento `demo.borrado`. Nunca se tocan los datos reales (MSP, clima, ONI, pronóstico) ni los volúmenes Docker.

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

En total **37 zonas y 185 ovitrampas en los 14 cantones**, con 17 semanas de lecturas (2.493 visitas con fecha final 26/12/2026), 125 reportes y 8 intervenciones. Las 83 ovitrampas que ya existían conservan su identificador, su nombre y su QR: las nuevas se añaden al final del catálogo (`ms2-etiquetas/src/demo/catalogo.ts`), y una prueba falla si alguna de las antiguas cambia.

### Quién visita qué

| Técnico | Zonas | Ovitrampas |
|---|---|---|
| 1 | Machala: Centro, 9 de Mayo, El Bosque, La Providencia | 20 |
| 2 | Machala: Las Brisas, Puerto Bolívar, Jubones, El Cambio, El Retiro | 21 |
| 3 | Huaquillas | 21 |
| 4 | Arenillas y Las Lajas | 20 |
| 5 | Santa Rosa y Atahualpa | 23 |
| 6 | Pasaje, El Guabo y Chilla | 30 |
| 7 | Piñas, Portovelo y Zaruma | 30 |
| 8 | Balsas y Marcabelí | 20 |

El reparto de las visitas está en `ms3-inspecciones/src/demo/calendario.ts`. Aparte, cada técnico tiene **parroquias asignadas**, que supervisión cambia en el panel («Técnicos»). La app le muestra primero las suyas; «Ver todas» enseña las 185 y escanear funciona con cualquiera.

La asignación inicial sale de las visitas de este lote. Sin `--aplicar` solo la enseña; repetirla no cambia a quien ya tenga una:

```powershell
docker compose exec inspection-service node dist/asignaciones/inicial.js
```

```powershell
docker compose exec inspection-service node dist/asignaciones/inicial.js --aplicar
```

| Técnico | Parroquias |
|---|---|
| 1 | Machala, 9 de Mayo, Jambelí y Jubones (urbanas de Machala) |
| 2 | La Providencia, El Cambio, Puerto Bolívar y Jubones (urbanas de Machala); El Retiro |
| 3 | Huaquillas |
| 4 | Arenillas, Palmales, La Victoria, La Libertad |
| 5 | Santa Rosa, Bellamaría (Santa Rosa), Paccha, Ayapamba |
| 6 | Pasaje, El Guabo, Barbones, Chilla |
| 7 | Piñas, Moromoro, Portovelo, Curtincapa, Zaruma, Huertas |
| 8 | Balsas, Bellamaría (Balsas), Marcabelí |

No llevan lote: `resembrar` y `borrar` no las tocan, porque van con la cuenta.

### La cronología

- **Instalación:** en las dos primeras semanas, por el técnico de la zona. Queda en `instalado_en` y en el historial de movimientos.
- **Visitas:** de lunes a viernes, de 08:00 a 16:30, una zona tras otra y con pausa de almuerzo. No hay en feriados nacionales.
- **Reportes:** los envían ciudadanos ya registrados. Pasan de recibido a en revisión y de ahí a atendido, descartado o por corregir, con la fecha y la persona de supervisión en el historial. Los de los últimos días siguen abiertos.
- **Alertas:** salen entre 1 y 5 minutos después de la visita que las causa, no a la hora de la siembra.

### La historia

| Qué influye | Regla (`ms3-inspecciones/src/demo/`) |
|---|---|
| Riesgo | El pronóstico provincial de `ml-service`, repartido como se explica abajo. |
| Altura | Factor `1,2 × e^−(metros/1100)^1,3`: 1,2 junto al mar, la mitad cerca de los 800 m y casi nada en Chilla (unos 2.460 m). Altura de cada zona según el relieve del panel (Copernicus DEM). |
| Lluvia | La lluvia real de 2 y 3 semanas antes, comparada con la media de las 17 semanas; mueve el resultado ±25 %. También decide cuántas ovitrampas aparecen secas. |
| Intervenciones | 8, en sábado: eliminación de criaderos, larvicida o visita casa a casa. La semana siguiente quedan en el 45 %, luego 25 %, 30 % y 50 %, y rebotan hasta cerca del 85 %, sin volver a lo de antes. |
| Imperfecciones | Un 6 % de las zonas se queda sin visita alguna semana, no se visitan todas las ovitrampas, un 7 % de las lecturas se envía días después, hay trampas secas y un conteo muy alto en Barbones (El Guabo) que convendría revisar. |

Con fecha final 26/12/2026 tenían huevos entre el 26 % y el 30 % de las lecturas en los cantones de la costa, el 6 % en Zaruma, el 5 % en Atahualpa y el 2 % en Chilla. Santa Rosa Sur queda sin lecturas en la semana actual.

Las intervenciones son **simuladas**: viven en `vectortrack_geolab.intervenciones`, cuyo validador solo admite `source: 'SIMULADO'`, y se ven en el panel (Mapa y Resumen). La app no las muestra. La pantalla ya no repite que son simuladas: lo dice el pie fijo.

### Del pronóstico al IPO (supuesto, no calibrado)

`ml-service` calcula el riesgo solo por **provincia**. El generador lo lee sin cambiarlo y lo reparte así:

`IPO = base de la semana × casos de la semana / media de las 17 × lluvia × altura × intervención × variación de la zona`

Bases por nivel: BAJO 7 %, MEDIO 18 %, ALTO 36 %, MUY_ALTO 55 %. La **base de la semana** se interpola para no saltar al doble al cambiar de nivel: cada nivel vale su base en el centro de su banda de tasa (bandas de `cortesRiesgo`) y entre dos centros se interpola según los casos estimados. La tasa se acota a la banda del nivel que dio `ml-service`, que puede haberlo frenado con el canal endémico. La tasa por 100.000 se deduce de los puntos del pronóstico que traen casos y tasa.

Los factores de casos y de lluvia se acotan a ±25 % y la variación a ±15 %; las tres zonas de foco suben un 50 % y fuera de ellas hay como mucho 2 ovitrampas positivas por zona. Es una regla para que la demostración sea coherente, no un modelo epidemiológico.

**Semanas de historia.** Para las semanas que el pronóstico no cubre se usan los **casos observados** que entrega `ml-service`, con el nivel que dan los cortes (ahí no se aplica el canal endémico), y el script lo avisa. Si tampoco hay observados, se usa la semana más cercana. El resumen provincial puede decir «MEDIO, SUBE» aunque algunas semanas salgan ALTO: es lo que entrega `ml-service`. Si `ml-service` no responde, la siembra aborta sin borrar las inspecciones anteriores.

La generación usa una semilla fija: con la misma fecha final y las mismas entradas salen los mismos datos.

## Privacidad

- Las coordenadas de las ovitrampas son de parques, plazas y cruces de calles de [OpenStreetMap](https://www.openstreetmap.org/copyright) (© colaboradores de OpenStreetMap, ODbL), guardadas con su id en `servicios/ms2-etiquetas/src/demo/catalogo.ts`. Las zonas son rectángulos aproximados, no límites oficiales; los contornos de cantón y parroquia sí lo son ([FUENTES.md](fase5/FUENTES.md#límites-cantonales-y-parroquiales)).
- Las **300 viviendas de Machala son puntos al azar**, no casas ni direcciones reales. En los demás cantones no hay capa de viviendas.
- Los reportes llevan coordenadas de 3 decimales (unos 100 m) y son de las 40 cuentas inventadas. Ningún nombre ni correo es de una persona real; `example.com` está reservado y no recibe correo.

## Reglas del sistema

La API rechaza inspecciones de más de 7 días y no admite la marca de simulado, así que el generador las inserta directamente en la base de inspection-service. Antes aplica las mismas comprobaciones: firma HMAC de cada ovitrampa contra tag-service, trampa activa, geocerca de 30 m con la misma consulta `$geoNear` y hora nunca futura. El evento se publica por el camino normal. Los reportes también van directos: no gastan ni cambian los límites de uso. Cada inspección es de la cuenta de su técnico, así que «Mis números» funciona con cualquiera de los 8.

## Fotos

Van en `datos-demo/fotos/`; nombres y formato en [su README](../datos-demo/fotos/README.md). Todas pasan por la misma limpieza que las fotos de la API (re-codificadas a JPEG, sin EXIF).

- **Reportes:** 50 de los 125 llevan foto, según el tipo. Cada una de las 18 sale 3 veces como máximo. Los de tipo «Otro» van sin foto.
- **Visitas:** una de cada diez, con las 4 de ovitrampas por igual. La foto coincide con lo registrado: 1 y 2 enseñan huevos; 3 y 4, no. Si cambias una, corrige `FOTOS_DE_OVITRAMPA` en `generador.ts`.
- **Las 4 de ovitrampas son imágenes generadas con IA**, no fotos de campo.

## Instalar y visitar en el aula

Un técnico puede instalar una de las 12 etiquetas (OV-0001 a OV-0012) y visitarla enseguida: el sitio donde la instala queda como su lugar oficial, y sigue a menos de 30 m. La regla no cambia.

**Antes**

- Imprimir los QR desde el panel de **producción** (Ovitrampas, «Reimprimir QR»). Los de la PC no valen allí: la firma es otra.
- Una cuenta de técnico, el GPS activado y conexión. En «Más», «Datos de demostración» apagado.
- Asignar al técnico la parroquia del aula, para que la ovitrampa nueva siga saliendo en «Mis parroquias».

**Pasos**

1. Escanear el QR y tocar «Instalar aquí».
2. Esperar a que la **Cola** quede vacía.
3. Volver a escanear el mismo QR, registrar la visita y enviarla.
4. En el panel: Ovitrampas la muestra con el nombre de quien la instaló; Inspecciones, con la visita y su foto.

**Si algo falla**

| Qué pasa | Qué hacer |
|---|---|
| «Instalar aquí» no se activa | El GPS tiene más de 15 m de error, algo normal bajo techo. Ir a una ventana o al patio y tocar «Volver a medir» |
| La visita sale rechazada por distancia | Acercarse y tocar «Corregir» en la Cola: vuelve a tomar la ubicación y conserva el conteo y las fotos |
| Dice que la ovitrampa no está registrada | Esperar unos segundos y «Reintentar» en la Cola |
| Se instaló en el sitio equivocado | Supervisión la escanea en el sitio bueno y toca «Reubicar aquí» |

- **Ensayar antes en la misma aula:** solo allí se sabe si el GPS baja de 15 m. Una etiqueta instalada no vuelve a «sin instalar», así que cada ensayo gasta una de las 12.
- Lo instalado y visitado así es un registro hecho a mano: `resembrar` no lo borra y cuenta en los indicadores.

**Comprobado el 26/12/2026** por el gateway, en un stack aparte: instalada con 12 m de precisión; visita a 8 m aceptada al primer intento, a los 0,3 s; a 29 m, aceptada; a 46 m, rechazada; instalar con 20 m de precisión, rechazado. El 22/12/2026 se había hecho con un teléfono en producción (11,8 m).

## Quitar restos de pruebas

`resembrar` y `borrar` no tocan lo que no lleva el lote. Para quitar cuentas, reportes, visitas y etiquetas de prueba del stack local:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/respaldo-local.ps1
powershell -ExecutionPolicy Bypass -File scripts/probar-respaldo-local.ps1 respaldos\<fecha>
powershell -ExecutionPolicy Bypass -File scripts/limpiar-pruebas.ps1 listar -Respaldo respaldos\<fecha>
powershell -ExecutionPolicy Bypass -File scripts/limpiar-pruebas.ps1 borrar -Respaldo respaldos\<fecha>
```

`listar` solo lee y deja la lista exacta en `lista-borrado.txt`. `borrar` exige un respaldo restaurado de prueba, que la lista no haya cambiado y escribir `SI`. Conserva `ADMIN_EMAIL`, las cuentas `@example.com`, los datos reales y OV-0001 a OV-0012 con su código y su QR, sin instalar.

En producción se elige qué cuentas se conservan: [DESPLIEGUE.md](DESPLIEGUE.md#quitar-los-restos-de-pruebas-del-servidor).

## Limitaciones

- **El pronóstico llega a la semana 3 de 2027** (hasta el 23 de enero). Con una fecha posterior el script avisa y usa la semana más cercana: conviene actualizar antes los datos reales y el pronóstico.
- La lluvia es **de toda la provincia**, no por cantón. Si falta la de una semana reciente, se usa el promedio de esa semana en otros años y el script lo avisa.
- Una inspección hecha a mano sobre una ovitrampa de demostración no lleva la marca y no se borra; `estado` y `borrar` avisan cuántas hay.
- `node dist/geolab/sembrar.js` devuelve la geobase a solo Machala con sus fechas fijas; se corrige con `resembrar`.
- Las fotos de inspección guardadas antes de este cambio conservan sus metadatos: las inspecciones no se corrigen ni se reescriben.
- notification-service borra a los 30 días su registro de ovitrampas positivas (índice TTL): justo después de sembrar hay más registros que unos minutos más tarde. Las alertas ya creadas no cambian.
- El ranking, la cobertura y la participación solo dejan elegir la semana actual y las 4 anteriores; el gráfico de focos y huevos enseña las 12 últimas y no las 17.
- La tarjeta «Cobertura de ovitrampas» de arriba sigue la semana elegida en la tarjeta de cobertura de abajo.
- Sin `PARTICIPACION_HMAC_SECRET` en `.env`, la participación se calcula desde MongoDB (cifras correctas, sin HyperLogLog), y la tarjeta del panel dice «Redis no responde» aunque Redis esté bien: conviene definirla antes de la defensa.
- En el panel, la participación ciudadana es siempre de toda la provincia; la semana de los indicadores se calcula con toda la provincia aunque se filtre por cantón.
