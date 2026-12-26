# Diseño de AEDEX: panel web y app móvil

Criterios de `web` y `movil`. Los valores viven solo en [web/src/tokens.css](../web/src/tokens.css) y [movil/src/theme/tokens.css](../movil/src/theme/tokens.css). `web/test/diseno.test.mjs` y `movil/diseno.test.mjs` comprueban lo que se puede automatizar: si una falla, se corrige el diseño, no la prueba. Qué pantallas faltan: [PROGRESO.md](PROGRESO.md#rediseño-v2-rama-featurerediseno-v2).

## Identidad: «El territorio y el agua»

- **Idea:** el dengue en El Oro depende del lugar (del manglar a la sierra) y del agua quieta. De ahí salen el relieve, las curvas de nivel y la onda.
- **Logotipo:** una loma en curvas de nivel que también es una A; el travesaño es el agua. Mismos trazos en `web/src/app/ui/logo.ts` y `movil/src/app/ui/logo.ts`.
- **Color:** azul profundo del golfo para la marca y las acciones; fondos neutros de niebla o de noche. El dorado, solo en el logotipo, en la ola de los dibujos vacíos y en la luz del relieve.
- **Gravedad:** amarillo, naranja y rojo son solo para la gravedad o un error, en áreas pequeñas. Siempre con palabra y medidor de cuatro pasos, nunca solo color.
- **Letra:** Geologica en títulos y cifras; Instrument Sans en texto. Se sirven desde el proyecto.
- **Lenguaje:** español simple, sin siglas, nombres de servicios ni identificadores internos. Un lote sin nota se nombra por su fecha.

## Reglas comunes

- Colores y degradados solo en `tokens.css`. En los componentes no se escriben colores, degradados ni emoji.
- Radios: `--radio-s`, `--radio-l`, círculo o cero. «Continuar con Google» usa su forma rectangular oficial, con las mismas esquinas que los demás botones. Letra: solo `--letra-*`, en `rem` para que «texto grande» funcione, con los mismos nombres en los dos proyectos: `cuerpo` 16, `detalle` 14 y `menor` 13, que es el mínimo. Un mismo tipo de texto mide lo mismo en todas las pantallas. `margin`, `padding` y `gap`: solo `--espacio-*`, `0`, `auto` o `calc` con ellos.
- Contraste AA en claro y oscuro: 4,5:1 en texto y 3:1 en bordes de control, foco y marcas. En el tema claro del móvil, 7:1 en el texto, para leer al sol.
- **«Sin datos» nunca parece «cero» ni «bajo»:** lleva trama y texto.
- **Datos reales y estimados** se distinguen a simple vista: línea continua y línea cortada, con leyenda en palabras.
- Casos y pronóstico son de la provincia. Por cantón solo hay ovitrampas: el color de un cantón sale de ellas y la leyenda lo dice.
- Cada animación guía o explica algo, ocurre una vez y no retrasa ninguna acción. «Reducir animaciones» y la preferencia del sistema la apagan.
- Foco visible, etiqueta en cada control y todo utilizable con teclado.
- Lo que se pliega responde en toda la fila y muestra su número o resumen al cerrarse.

## Panel web

- **Medidas:** cuerpo de 16 px, detalle de 14 y menor de 13; títulos de 18, 22, 30 y 44 px, y de portada adaptables; espacios de 4 a 112 px (`--espacio-1` a `--espacio-9`); controles de 44 px, o 36 px con densidad compacta y ratón.
- **Anchos de referencia:** 1366 y 1920 px, buena lectura a 950 px y uso posible a 390 px. Ninguna página se desplaza de lado.
- **Letra del navegador:** los cortes de pantalla van en `em` y la barra lateral en `rem`, así que con la letra al 150 % la página se reordena como en una pantalla más estrecha, sin cortarse.
- **Menú:** barra lateral de 104 px; bajo 940 px pasa arriba con menú plegable. Usuarios solo aparece para ADMIN.
- **Título:** Resumen, Pronóstico y Alertas empiezan con la respuesta. Ovitrampas, Inspecciones, Usuarios y Ajustes llevan su nombre y una línea de apoyo.
- **Filtros:** una línea compacta, sin caja. «Limpiar filtros» solo aparece si hay alguno puesto (Usuarios no lo lleva).
- **Tablas:** clases de `web/src/listado.scss`. Encabezado fijo y filas de unos 50 px. Al estrecharse, una columna baja bajo otra en vez de cortarse; en el teléfono cada fila es una ficha corta y el resto se ve al abrirla.
- **Acciones:** un botón lleno por pantalla. Las secundarias llevan borde y 44 px (`button`, `a.boton`). Las que se repiten en cada fila van sin caja (`.enlace`): texto con peso, zona completa para tocar y fondo suave al pasar. Dentro de un párrafo, un enlace sigue siendo un enlace. El detalle va en «Ver más» (`.ver-mas` o las filas que se abren). «Desactivar» y «Retirar» son discretas y piden confirmación junto a lo que cambian, en azul y no en amarillo.
- **Mapa:** responde «¿dónde hay que actuar hoy?». Paneles plegables con pestaña, «Ocultar paneles» (Alt + P) y modo sala. «Simulado» y la atribución siempre visibles. Detalle en [MAPA.md](MAPA.md).
- **3D:** `three` se descarga solo donde se usa, con `import()` en `web/src/app/relieve/`. «Gráficos 3D» tiene Automático, Alta calidad y Ligero; Ligero no descarga `three` y ofrece los mismos datos.
- **Ajustes:** título del grupo a la izquierda y controles a la derecha, separados por líneas finas.

## App móvil

- **Medidas:** cuerpo y títulos de grupo de 16 px, detalle de 14 y menor de 13; títulos de 20, 28 y 30 px y cifra de 48; toque mínimo de 48 px y 56 px en la acción principal. Se comprueba a 390×844 y 360×740.
- **Tranquila:** el técnico la usa de pie, al sol y con una mano; el ciudadano la abre unos segundos. Refinar es quitar.
- Una cosa importante y un botón lleno por pantalla. El azul relleno, solo para la acción principal y lo seleccionado. Las demás acciones de la pantalla llevan borde (`secundario`), en rojo si borran o descartan (`peligro`). Sin caja (`texto`) quedan «Cancelar», «Saltar» y lo que se repite en cada fila.
- **Niveles:** Normal, Algo alto, Alto y Muy alto, con los mismos nombres en el panel. En el Inicio se ven solo el nivel, el último dato con sus fechas y una frase de lo que se espera; las cifras de la estimación van en «Ver más». Se dicen fechas, no números de semana.
- Separar con espacio y líneas finas: sin cajas dentro de cajas, tarjetas con degradado, sombras grandes ni dibujos de fondo. La bienvenida y la entrada llevan curvas de nivel muy tenues.
- No repetir en cada fila lo que ya dice el filtro o el título.
- Sin 3D. Movimiento breve, solo al entrar, al tocar o al cambiar un dato.
- **Entrada:** al abrir, el logotipo se dibuja una vez (la loma y luego la ola) y las curvas del fondo se trazan; al entrar bien, la ola hace una onda corta. No bloquea los campos ni espera a la animación.
- **Dibujos vacíos** (`ui/vacio.ts`): la loma del logotipo con sus curvas y la ola dorada; cada caso cambia un solo detalle. El panel usa el mismo dibujo (`web/src/app/ui/estado-vacio.ts`).
- **Nombres:** Inspección, Reubicar, Historial y Cola muestran el lugar (`core/nombres.ts`: «Marcabelí Centro, ovitrampa 1») con el código debajo; las que solo tienen código `OV` se quedan igual. Es solo para leer: se guarda y se envía el código.
- **Tanque del ciudadano:** solo contorno, agua casi plana, cuatro niveles y escala discreta. El agua sube una vez y se queda quieta; al tocarla hace una onda. «Sin datos» es un tanque tapado y rayado.
- **Hoy:** primero la siguiente ovitrampa, después un solo avance; la cola aparece solo si hay algo pendiente.
- **Avisos y errores, un solo sistema:** superficie neutra, icono fino y texto corto que dice qué pasó y qué hacer, sin códigos. La confirmación y la información se van solas; el problema que pide acción se queda, y es el único con rojo (icono y filo fino). Un solo botón: «Reintentar» o «Corregir». Salen de uno en uno, hacen sitio al contenido en vez de taparlo, y se quitan deslizando a un lado o con la X. Quitar el aviso no borra el problema, que sigue en su lista.
- **Error de un campo:** junto al campo, nunca en un aviso flotante.
- **Cola y Mis reportes:** primero «Necesita tu atención», después «Por enviar» con el motivo de la espera, borradores y enviados. Sin conexión no se muestra como error. Una ovitrampa nueva no enseña su código hasta que el servidor responde.
- **Más:** corto; lo que casi nadie toca va plegado en «Avanzado». No se anuncian funciones que no existen.
- **Palabras:** la persona siempre lee «ovitrampa», aunque el código y los datos digan `trampa` (`textos.test.mjs` lo comprueba). El botón dice lo que hará.
- **Gráficos:** un estado o un tipo en cero no gasta una fila.

## Componentes que se reutilizan

| Panel (`web/src/app/ui`, salvo indicación) | Para qué |
|---|---|
| `encabezado-pagina` | Título, línea de apoyo, «Simulado» y acciones |
| `web/src/listado.scss` | `.listado`, `.filtros`, `.buscar`, `.hoja`, `.enlace`, `.marca-estado` |
| `tarjeta-grafico`, `graficos/` | Gráfico con descripción, fuente, «Ver como tabla» y plegado |
| `panel-lateral` | Detalle o formulario; Escape lo cierra y devuelve el foco |
| `paginacion`, `esqueleto`, `estado-vacio`, `estado-error` | Listas y sus estados |
| `.aviso` y `.lectura-publica` (`web/src/styles.scss`) | Avisos y páginas públicas de lectura |
| `chip-severidad` | Medidor de gravedad de cuatro pasos |
| `cifra`, `icono`, `logo` | Número animado, juego único de iconos y marca |
| `etiqueta-simulado`, `pie-demo` | Lo simulado, una vez por pantalla, y el pie fijo |

| App (`movil/src/app/ui`, salvo indicación) | Para qué |
|---|---|
| `boton`, `campo`, `segmentos`, `interruptor`, `fila` | Controles y listas |
| `tarjeta`, `banner`, `vacio`, `skeleton`, `chip` | Bloques, avisos en línea y estados |
| `.ui-pagina`, `.ui-filas`, `.ui-lista`, `.ui-pliegue` (`movil/src/theme/ui.scss`) | Página sin cajas, listas con línea fina y secciones plegadas |
| `componentes/aviso`, `deslizar`, `turno-avisos` | Aviso flotante, su gesto y el orden de salida |
| `tanque`, `agua`, `semaforo` | Nivel de la semana del ciudadano |
| `logo`, `pestanas`, `sparkline` | Marca, barra inferior y tendencia |
| `componentes/franja-sync`, `indicador-pendientes`, `confirmacion-envio` | Cola y envíos |
| `componentes/como-llegar`, `permiso-denegado`, `etiqueta-simulado`, `pie-demo` | Ruta, permisos y datos simulados |

## Decisiones aprobadas

- Dirección visual de Entrada, Resumen y Mapa, con el relieve real en 3D y su modo ligero.
- Pronóstico, Alertas, Ovitrampas, Inspecciones, Usuarios y Ajustes (23/12/2026).
- En la app, el estilo tranquilo y las pantallas de la etapa 1: Bienvenida, Entrada, Hoy, Inicio del ciudadano, Revisión con su detalle y Mapa del técnico.
- Escanear, Inspección, Instalación, Cola, Historial y el sistema único de avisos (23/12/2026).
- Tanque con cuatro niveles, en versión sutil.
- El contador de Alertas suma críticas y altas de los últimos 7 días, igual que la pantalla. Resumen cuenta la semana epidemiológica en curso, por eso puede diferir.
- Críticas y Altas empiezan abiertas; Medias y Bajas, agrupadas por zona. Se puede volver al orden por fecha.
- El ciudadano ve primero el valor esperado y después el rango.

## Decisiones rechazadas: no repetir

- El diseño de la rama `feature/rediseno-la-tira`: tiras de papel, banderines y óvalos o puntos como huevos.
- Morado o berenjena como marca y grandes bloques de color plano.
- Entrada partida en dos mitades con un dibujo geométrico.
- Rombos, triángulos, octágonos y escudos como símbolos de riesgo.
- Pantallas hechas solo de cajas blancas iguales, píldoras en todas partes y etiquetas repetidas en cada fila.
- Listas interminables, columnas vacías, filtros enormes y tablas que se cortan.
- Tanque realista, con vidrio grueso, brillos, rayos de luz o fondo rojizo.
- LAT/LON en el mapa y fórmulas o siglas a la vista en Pronóstico.
- Presentar bocetos u opciones: se diseña directamente en las pantallas reales.

## Etiqueta «SIMULADO»

**`MOSTRAR_ETIQUETA_SIMULADO`** en `.env` (marcador en `.env.example`). Por defecto `true`; solo el texto `false` la apaga.

**Lo normal es `true`, también en el sitio público. `false` se usa solo durante una presentación.** Al terminar, volver a `true`. En el servidor: [DESPLIEGUE.md](DESPLIEGUE.md#ocultar-la-etiqueta-simulado-en-una-presentación).

Aplicar el cambio (no hace falta reconstruir imágenes; `restart` no vuelve a leer `.env`) y recargar el panel o reabrir la app:

```powershell
docker compose up -d api-gateway
```

Cómo llega: el gateway la publica en `GET /api/config` (sin token, solo ese booleano). La leen `web/src/app/core/simulado.ts` y `movil/src/app/core/simulado.ts`, los únicos que deciden. El panel muestra la etiqueta si no puede leerla. La app usa lo último que leyó y, si nunca pudo, la muestra.

Con `true` hay una sola etiqueta por pantalla; el « (simulado)» de los nombres de zona y barrio no se repite en las filas.

Con `false`:

- Desaparece la etiqueta de todas las pantallas del panel y de la app. En la app, el rótulo del modo demostración pasa a «Datos de demostración».
- Siguen igual el pie «Demo académica · reportes e inspecciones simulados», los CSV («DATOS SIMULADOS»), las frases que explican la geobase simulada, la base de datos y las API (el `origen` de epi-service no cambia).
- Los datos reales (MSP, clima, ONI y pronóstico) no llevan etiqueta con ningún valor y muestran su fuente y fecha.

## Referencias

Solo inspiración: no se copian marcas, logotipos, textos ni código.

- **kepler.gl** (demo de terremotos de California): paneles de mapa por pestañas (capas, filtros, mapa base) y filtros como tarjetas plegables con su estado.
- **Felt:** escala discreta y leyenda flotante compacta.
- **Linear:** contención: un acento, bordes finos, densidad ajustable y foco visible.
- **Informes de dengue de la OPS:** semana epidemiológica, comparación con la semana anterior, fuente y aviso de datos preliminares.
