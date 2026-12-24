/** Programas de la tarjeta gráfica para el relieve y las columnas. */

export const TERRENO_VERTICE = /* glsl */ `
uniform sampler2D uAltura;
uniform float uExagera;
uniform float uAlza;
varying vec2 vUv;
varying vec3 vMundo;
void main() {
  vUv = uv;
  float h = texture2D(uAltura, uv).r;
  vec4 mundo = modelMatrix * vec4(position.x, h * uExagera * uAlza, position.z, 1.0);
  vMundo = mundo.xyz;
  gl_Position = projectionMatrix * viewMatrix * mundo;
}`;

export const TERRENO_FRAGMENTO = /* glsl */ `
precision highp float;
uniform sampler2D uAltura;   // r: kilómetros, g: hundimiento respecto a su entorno, b: mar
uniform sampler2D uCantones; // r: número de cantón / 255
uniform sampler2D uLineas;   // r: límites cantonales, g: límite provincial
uniform vec2 uPaso;          // un punto de la cuadrícula, en uv
uniform vec2 uMedida;        // ancho y largo del terreno, en unidades de la escena
uniform float uExagera;
uniform float uAlza;
uniform vec3 uSol;           // dirección hacia el sol
uniform vec3 uColorSol, uColorSombra, uNiebla;
uniform vec3 uMar, uMarHondo, uCosta, uValle, uMonte, uCumbre, uLinea, uBorde, uVecino;
uniform vec4 uTinte[15];     // color del cantón y cuánto cubre
uniform float uTrama[15];    // 1: sin datos, rayado
uniform float uTinteGeneral;
uniform float uEncima;       // cantón bajo el cursor
uniform float uGuia;         // cantón por donde empezar: lleva contorno
uniform float uFoco;         // cantón elegido (los demás se apagan)
uniform float uFuerzaFoco;
uniform sampler2D uParroquias, uDetalle; // r: número de parroquia / 255, en todo el cantón y en la que se mira de cerca
uniform vec4 uMarco, uMarcoDetalle;      // esquina de cada imagen y cuánto ampliarla, en uv
uniform vec3 uTono[32];      // tono de cada parroquia
uniform float uElegida[32];
uniform float uDivision;     // 1: el cantón elegido se ve por parroquias
uniform float uHayElegida;
uniform float uParroquiaEncima;
uniform float uBarrido;      // altura, en km, a la que va la curva que descubre el relieve
uniform float uLimite;       // fuerza de los límites cantonales
uniform float uBrillo;
uniform float uCurvas;
uniform float uPasosSombra;
uniform vec3 uCamara;
uniform float uLejos;
varying vec2 vUv;
varying vec3 vMundo;

float alto(vec2 p) { return texture2D(uAltura, p).r; }

float curva(float h, float cada, float grosor) {
  float v = h / cada;
  float d = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-5);
  return 1.0 - smoothstep(grosor - 0.6, grosor + 0.6, d);
}

int parroquiaEn(vec2 p) {
  vec2 q = (p - uMarcoDetalle.xy) * uMarcoDetalle.zw;
  if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0) return int(texture2D(uDetalle, q).r * 255.0 + 0.5);
  q = (p - uMarco.xy) * uMarco.zw;
  if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0) return int(texture2D(uParroquias, q).r * 255.0 + 0.5);
  return 0;
}

void main() {
  vec4 punto = texture2D(uAltura, vUv);
  float h = punto.r;
  float escala = uExagera * max(uAlza, 0.05);
  vec2 celda = uMedida * uPaso * 2.0;
  vec3 n = normalize(vec3(
    (alto(vUv - vec2(uPaso.x, 0.0)) - alto(vUv + vec2(uPaso.x, 0.0))) * escala / celda.x,
    1.0,
    (alto(vUv - vec2(0.0, uPaso.y)) - alto(vUv + vec2(0.0, uPaso.y))) * escala / celda.y));

  int canton = int(texture2D(uCantones, vUv).r * 255.0 + 0.5);
  float dentro = canton > 0 ? 1.0 : 0.0;
  // Dentro del límite oficial no se pinta agua: los esteros salían como manchas entre las islas
  float mar = smoothstep(0.35, 0.65, punto.b) * (1.0 - dentro);
  int parroquia = uDivision > 0.001 ? parroquiaEn(vUv) : 0;
  float dividida = parroquia > 0 ? uDivision : 0.0;

  // Tierra: de la costa a la cumbre
  vec3 tierra = mix(uCosta, uValle, smoothstep(0.01, 0.45, h));
  tierra = mix(tierra, uMonte, smoothstep(0.7, 1.9, h));
  tierra = mix(tierra, uCumbre, smoothstep(2.1, 3.7, h));
  tierra = mix(tierra, uVecino, (1.0 - dentro) * 0.78);

  // Datos: el color del cantón tiñe la tierra sin borrar el relieve
  vec4 tinte = canton > 0 ? uTinte[canton - 1] : vec4(0.0);
  // Cuatro muestras alrededor suavizan el borde entre dos colores
  vec2 vecino = uPaso * 0.3;
  vec4 mezcla = tinte * 2.0;
  for (int i = 0; i < 4; i++) {
    vec2 lado = i == 0 ? vec2(1.0, 0.4) : i == 1 ? vec2(-1.0, -0.4) : i == 2 ? vec2(-0.4, 1.0) : vec2(0.4, -1.0);
    int otro = int(texture2D(uCantones, vUv + vecino * lado).r * 255.0 + 0.5);
    mezcla += otro > 0 ? uTinte[otro - 1] : vec4(tinte.rgb, 0.0);
  }
  tinte = mezcla / 6.0;
  float elegida = parroquia > 0 ? uElegida[parroquia - 1] : 0.0;
  if (parroquia > 0) tinte = mix(tinte, vec4(uTono[parroquia - 1], 0.74 + 0.12 * elegida), uDivision);
  float rayas = canton > 0 ? uTrama[canton - 1] * (1.0 - dividida) : 0.0;
  // Sin datos el terreno se aplana un poco: se lee como apagado
  n = normalize(mix(n, vec3(0.0, 1.0, 0.0), rayas * 0.6));
  float raya = smoothstep(0.30, 0.36, abs(fract((vMundo.x + vMundo.z) * 3.2) - 0.5));
  float cubre = tinte.a * uTinteGeneral * mix(1.0 - 0.3 * uFuerzaFoco, 1.0, rayas);
  // Sin datos: gris y rayado, para que no se confunda con ningún nivel
  // La luz del cielo tira a azul, el color de «Ninguna»: el gris va algo cálido para compensarla
  vec3 gris = vec3(dot(tinte.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.06, 1.0, 0.9);
  vec3 pintado = mix(tinte.rgb, mix(gris, min(gris * 1.7 + 0.06, vec3(1.0)), raya * 0.75), rayas);
  // Bajo un color de dato la tierra va en gris: el verde del valle no cambia el tono
  tierra = mix(tierra, vec3(dot(tierra, vec3(0.3, 0.59, 0.11))) * 1.08, step(0.01, tinte.a) * uTinteGeneral * 0.75);
  tierra = mix(tierra, pintado, mix(cubre, 0.92 * uTinteGeneral, rayas));

  // Sombra que echan las montañas
  float sombra = 1.0;
  if (uPasosSombra > 0.5) {
    vec3 haciaSol = uSol / max(length(uSol.xz), 0.001);
    vec2 paso = haciaSol.xz / uMedida;
    float y = h * escala;
    float abierto = 1.0;
    float d = 0.03;
    for (int i = 0; i < 28; i++) {
      if (float(i) >= uPasosSombra) break;
      vec2 p = vUv + paso * d;
      if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) break;
      float libre = y + haciaSol.y * d + 0.004 - alto(p) * escala;
      abierto = min(abierto, 0.5 + 9.0 * libre / d);
      d *= 1.17;
      d += 0.012;
    }
    sombra = mix(smoothstep(0.0, 1.0, abierto), 0.8, rayas * 0.8);
  }
  float hueco = clamp(1.0 - punto.g * 2.4, 0.35, 1.12);
  float luz = max(dot(n, uSol), 0.0) * sombra;
  float cielo = (0.55 + 0.45 * n.y) * hueco;
  vec3 color = tierra * (uColorSol * luz * 1.28 + uColorSombra * cielo * 0.82);

  // Mar: hondo lejos de la orilla, con el reflejo del sol
  float orilla = smoothstep(0.0, 0.03, alto(vUv + vec2(0.012, 0.0)) + alto(vUv - vec2(0.0, 0.012)) + alto(vUv + vec2(0.0, 0.012)));
  vec3 agua = mix(uMarHondo, uMar, orilla * 0.8);
  vec3 mirada = normalize(uCamara - vMundo);
  float brillo = pow(max(dot(reflect(-uSol, vec3(0.0, 1.0, 0.0)), mirada), 0.0), 14.0) * 0.5;
  agua += uColorSol * brillo * uBrillo;
  agua = mix(agua, uNiebla, pow(1.0 - max(mirada.y, 0.0), 4.0) * 0.5);
  color = mix(color, agua, mar);

  // Curvas de nivel: cada 100 m, marcadas cada 500
  float cerca = 1.0 - smoothstep(0.35, 1.0, distance(uCamara, vMundo) / uLejos);
  float lineas = max(curva(h, 0.1, 0.35) * 0.3 * cerca, curva(h, 0.5, 0.55) * 0.75);
  // En lo llano a 0 m la curva rellenaría celdas enteras
  lineas *= smoothstep(0.02, 0.05, h);
  color = mix(color, uLinea, lineas * uCurvas * (1.0 - mar) * mix(0.35, 1.0, dentro));

  // Cantones: límites, cursor y elegido
  vec4 trazos = texture2D(uLineas, vUv);
  // Muy de cerca la imagen de los límites se ve borrosa: ahí bastan los bordes de las parroquias
  trazos *= 1.0 - uDivision * (1.0 - smoothstep(0.2, 0.6, fwidth(vUv.x) * 4.0 / uPaso.x));
  color = mix(color, uBorde, trazos.r * uLimite);
  color = mix(color, uBorde, trazos.g * 0.95);
  float esEncima = abs(float(canton) - uEncima) < 0.5 && canton > 0 ? 1.0 : 0.0;
  color = mix(color, uBorde, esEncima * 0.2);
  if (uGuia > 0.5) {
    vec2 g = fwidth(vUv) * 1.7;
    float iguales = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7854;
      float otro = texture2D(uCantones, vUv + g * vec2(cos(a), sin(a))).r * 255.0;
      iguales += step(abs(otro - uGuia), 0.5) / 8.0;
    }
    float suyo = abs(float(canton) - uGuia) < 0.5 ? 1.0 - iguales : iguales;
    color = mix(color, uBorde, clamp(suyo * 2.6, 0.0, 1.0));
  }
  if (uDivision > 0.001) {
    // Borde de grosor fijo en pantalla: se mira si alrededor hay otra parroquia
    vec2 g = fwidth(vUv);
    float otras = 0.0;
    float deElegida = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7854 + 0.2;
      vec2 lado = vec2(cos(a), sin(a));
      otras += parroquiaEn(vUv + g * 1.3 * lado) != parroquia ? 0.125 : 0.0;
      int q = parroquiaEn(vUv + g * 2.6 * lado);
      deElegida += abs((q > 0 ? uElegida[q - 1] : 0.0) - elegida) > 0.5 ? 0.125 : 0.0;
    }
    color = mix(color, mix(color, uNiebla, 0.5), dividida * uHayElegida * (1.0 - elegida));
    if (parroquia > 0 && abs(float(parroquia) - uParroquiaEncima) < 0.5) color = mix(color, uBorde, 0.22 * uDivision);
    color = mix(color, uBorde, clamp(otras * 2.4, 0.0, 0.95) * uDivision);
    color = mix(color, uLinea, clamp(deElegida * 3.0, 0.0, 1.0) * uDivision * uHayElegida);
  }
  float esFoco = max(dividida, abs(float(canton) - uFoco) < 0.5 ? 1.0 : 0.0);
  color = mix(color, mix(color, uNiebla, 0.62), uFuerzaFoco * (1.0 - esFoco));

  // La curva que sube descubriendo el territorio
  float descubierto = smoothstep(uBarrido + 0.04, uBarrido - 0.5, h);
  color = mix(mix(uNiebla, color, 0.5), color, descubierto);
  float frente = exp(-pow((h - uBarrido) / 0.028, 2.0)) * step(uBarrido, 4.2) * (1.0 - mar);
  color += uColorSol * frente * 0.3;

  // Bruma con la distancia y bordes que se deshacen
  float lejania = smoothstep(0.55, 1.25, distance(uCamara, vMundo) / uLejos);
  color = mix(color, uNiebla, lejania * 0.85);
  vec2 canto = min(vUv, 1.0 - vUv) * uMedida;
  float alfa = smoothstep(0.0, 1.5, min(canto.x, canto.y));
  // Un grano mínimo evita las franjas en los degradados al proyectar
  color += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
  gl_FragColor = vec4(color * alfa, alfa);
}`;

export const COLUMNA_VERTICE = /* glsl */ `
attribute vec3 aColor;
attribute float aDesde;
attribute float aHasta;
attribute float aTurno;
attribute float aEncima;
uniform float uTiempo;
uniform float uGrosor;
uniform float uEstira;
varying vec3 vColor;
varying vec3 vNormalMundo;
varying float vAltura;
varying float vEncima;
void main() {
  float t = clamp((uTiempo - aTurno * 0.35) / 0.65, 0.0, 1.0);
  t = 1.0 - pow(1.0 - t, 3.0);
  float largo = mix(aDesde, aHasta, t);
  vec3 p = position;
  p.y *= max(largo * uEstira, 0.0005);
  p.xz *= (largo < 0.002 ? 0.0 : 1.0 + aEncima * 0.35) * uGrosor;
  vColor = aColor;
  vEncima = aEncima;
  vNormalMundo = normalize(normal);
  vAltura = position.y;
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0);
}`;

export const COLUMNA_FRAGMENTO = /* glsl */ `
precision highp float;
uniform vec3 uSol;
varying vec3 vColor;
varying vec3 vNormalMundo;
varying float vAltura;
varying float vEncima;
void main() {
  float luz = 0.72 + 0.38 * max(dot(vNormalMundo, uSol), 0.0) + 0.16 * step(0.9, vNormalMundo.y);
  vec3 c = vColor * luz * mix(0.62, 1.08, vAltura) + vEncima * 0.12;
  gl_FragColor = vec4(c, 1.0);
}`;

export const CIELO_VERTICE = /* glsl */ `
varying float vAlto;
void main() {
  vAlto = position.y * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

export const CIELO_FRAGMENTO = /* glsl */ `
precision highp float;
uniform vec3 uArriba, uAbajo, uNiebla;
varying float vAlto;
void main() {
  vec3 c = mix(uAbajo, uArriba, smoothstep(0.42, 1.0, vAlto));
  c = mix(uNiebla, c, smoothstep(0.1, 0.55, vAlto));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 90.0;
  gl_FragColor = vec4(c, 1.0);
}`;
