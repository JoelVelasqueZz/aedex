# Diseño del panel web

Criterios de `web`. Los valores viven en un solo archivo, [tokens.css](../web/src/tokens.css), y `web/test/diseno.test.mjs` comprueba las reglas que se pueden automatizar.

## Escala de letra

| Token | Tamaño | Peso | Uso |
|---|---|---|---|
| `--letra-etiqueta` | 12 px | 600, mono, mayúsculas | etiquetas de sección, fuentes, ayudas |
| `--letra-texto` | 14 px | 400 | texto corriente y controles |
| `--letra-subtitulo` | 16 px | 600 | subtítulos y marca de la barra |
| `--letra-seccion` | 20 px | 600 | título de sección |
| `--letra-cifra-s` | 28 px | 600, Space Grotesk | título de página y cifras secundarias |
| `--letra-cifra` | 40 px | 600, Space Grotesk | cifra de un indicador |

Van en `rem` para que «texto grande» las amplíe. No se escriben tamaños sueltos.

## Escala de espacios

`--espacio-1` a `--espacio-7`: 4, 8, 12, 16, 24, 32 y 48 px. Todo `margin`, `padding` y `gap` usa estos tokens (se admiten `0`, `auto` y `calc` con tokens). Bordes y contornos de 1 px quedan fuera de la regla. La densidad compacta reduce los tres intermedios.

Las tarjetas comparten relleno (24 px) y sus etiquetas caben en una línea, para que las cifras queden alineadas.

## Reglas

- Un solo acento: teal. El rojo, naranja y amarillo solo significan severidad o error.
- La severidad se dice con texto, forma y color; nunca solo con color.
- Translucidez solo en paneles sobre el mapa; el resto son tarjetas sólidas.
- Radios de 12 y 16 px (y círculos). Sombras mínimas.
- Sin degradados (la coropleta usa cuatro tonos planos), sin emoji.
- Cifras tabulares y español natural.
- Lo simulado se rotula «SIMULADO»: una vez por pantalla como chip y, en el Resumen, además en la fuente de cada cifra. El rótulo se puede ocultar (ver «Etiqueta «SIMULADO»»); el pie «Demo académica» no.
- Los avisos sobre el mapa nunca se solapan con paneles, ficha ni riel.
- Una aclaración no es una alerta: va en tarjeta con borde fino e icono de información, sin color de severidad.
- La severidad crítica lleva un octágono de 14 px con un signo de exclamación calado; las demás, formas de 11 px.

## Etiqueta «SIMULADO»

**`MOSTRAR_ETIQUETA_SIMULADO`** en `.env` (marcador en `.env.example`). Por defecto `true`; solo el texto `false` la apaga.

**Lo normal es `true`, también en el sitio público. `false` se usa solo durante una presentación.** Al terminar, volver a `true`. En el servidor: [DESPLIEGUE.md](DESPLIEGUE.md#ocultar-la-etiqueta-simulado-en-una-presentación).

Aplicar el cambio (no hace falta reconstruir imágenes; `restart` no vuelve a leer `.env`) y recargar el panel o reabrir la app:

```powershell
docker compose up -d api-gateway
```

Cómo llega: el gateway la publica en `GET /api/config` (sin token, solo ese booleano). La leen `web/src/app/core/simulado.ts` y `movil/src/app/core/simulado.ts`, los únicos que deciden. El panel muestra la etiqueta si no puede leerla. La app usa lo último que leyó y, si nunca pudo, la muestra.

Con `false`:

- Desaparecen el chip y el «· SIMULADO» de tarjetas, listas, popups y ficha, y el « (simulado)» de los nombres de barrio en el mapa. En la app, el rótulo del modo demostración pasa a «Datos de demostración».
- Siguen igual el pie «Demo académica · reportes e inspecciones simulados», los CSV («DATOS SIMULADOS»), las frases que explican la geobase simulada, la base de datos y las API (el `origen` de epi-service no cambia).
- Los datos reales (MSP, clima, ONI y pronóstico) no llevan etiqueta con ningún valor y muestran su fuente y fecha.

## Contraste

WCAG AA en los dos temas: 4,5:1 para texto y 3:1 para bordes de control, foco y marcas. El texto secundario del tema oscuro ronda 6:1 y se distingue del principal.

## Accesibilidad

Foco visible, etiquetas en todos los controles, `prefers-reduced-motion`, transiciones de 160 ms. Los controles miden 44 px; en la barra y con ratón, 36 px (en pantallas táctiles vuelven a 44).

## Composición

- **Barra:** logo, seis pestañas con icono (sin icono bajo 1220 px; se pliega bajo 940), cantón (menú), tema (botón) y usuario.
- **Mapa:** lienzo a pantalla completa. Riel a la derecha con un panel a la vez (Capas se abre solo la primera visita), ficha a la derecha, leyenda compacta abajo. En móvil, riel abajo y paneles como hoja inferior.
- **Resumen:** ancho máximo de 1200 px y cuadrícula de 4, 2×2 (bajo 1150 px) o 1 columna (bajo 560 px): etiqueta, cifra, cambio frente a la semana anterior y fuente.
- **Gráficos:** SVG propio dentro de `ui/tarjeta-grafico`: etiqueta mono, descripción en una frase, dibujo, fuente con «SIMULADO» y «Ver como tabla». Series neutras en teal, distinguidas por la forma del punto; las barras de severidad usan sus tokens y el chip.
- **Listas y tablas:** máximo de 1200 px. El detalle se abre en un panel lateral (se cierra con Escape). Una tabla ancha se desplaza dentro de su tarjeta, nunca la página.
- **Aviso de alerta nueva:** uno a la vez, arriba al centro bajo la barra, con «Ver».
- **Ajustes:** dos columnas de tarjetas sólidas; una sola bajo 800 px.
- **Login:** marca y formulario en dos columnas que comparten borde superior e inferior, con los nombres de los barrios junto a sus contornos; una columna hasta 640 px. La marca usa una copia fija de la geobase simulada, comprobada por `test/portada.test.mjs`.

## Referencias

Solo inspiración: no se copian marcas, logotipos, textos ni código.

- **kepler.gl** (demo de terremotos de California): paneles de mapa por pestañas (capas, filtros, mapa base) y filtros como tarjetas plegables con su estado.
- **Felt:** etiquetas de sección pequeñas en mayúsculas, barra de coordenadas y escala, leyenda flotante compacta.
- **Linear:** contención: un acento, bordes finos, densidad ajustable y foco visible.
- **Informes de dengue de la OPS:** semana epidemiológica, comparación con la semana anterior, fuente y aviso de datos preliminares.
