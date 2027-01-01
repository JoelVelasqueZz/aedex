// Monta docs/img/demo.gif y docs/img/vista-previa.png con las capturas de capturar.mjs.
// Las capturas solo se recortan y se escalan. Uso, desde la raíz: node scripts/gif/componer.mjs <carpeta de herramientas>
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FONDO, icono } from '../marca/marca.mjs';

const [herramientas] = process.argv.slice(2);
if (!herramientas) throw new Error('Falta la carpeta con node_modules (ver scripts/gif/README.md)');
const salida = resolve(import.meta.dirname, 'salida');
const cuadros = resolve(salida, 'cuadros');
const img = resolve(import.meta.dirname, '../../docs/img');
mkdirSync(cuadros, { recursive: true });

// Recortes del panel, en píxeles de la pantalla de 1024 × 768: [x, y, ancho]. El alto sale de la columna.
const PANEL = { tabla: [104, 0, 640], detalle: [375, 0, 649], mapa: [110, 0, 560], pronostico: [104, 0, 690], grafica: [130, 50, 855] };
const MAPA = 'Mapa: © Stadia Maps, © OpenMapTiles, © OpenStreetMap';

/** Cada cuadro: milisegundos, columna activa y lo que enseña cada una. Lo que no se dice se queda como estaba. */
const PASOS = [
  ['La ciudadanía reporta agua acumulada', [
    { ms: 1100, activa: 'izq', izq: 'c1-tipo', centro: ['w0-reportes', 'tabla'], der: 't1-ruta' },
    { ms: 1100, izq: 'c2-foto' },
    { ms: 1300, izq: 'c3-enviado' },
  ]],
  ['El reporte aparece en el panel', [
    { ms: 1300, activa: 'centro', centro: ['w1-reportes', 'tabla'] },
    { ms: 1500, centro: ['w2-detalle', 'detalle'] },
  ]],
  ['Supervisión lo revisa en la app', [
    { ms: 1200, centro: ['s1-detalle'] },
    { ms: 1600, centro: ['s2-revision'] },
  ]],
  ['Aparte, el técnico lee el QR de una ovitrampa', [
    { ms: 1200, activa: 'der', centro: ['w3-mapa-antes', 'mapa'] },
    { ms: 1700, der: 't2-escanear' },
  ]],
  ['Registra la visita sin señal', [
    { ms: 1300, der: 't3-conteo' },
    { ms: 1700, der: 't4-cola' },
  ]],
  ['Vuelve la señal y se envía', [{ ms: 2500, der: 't5-enviado' }]],
  ['El mapa ya muestra la lectura', [
    { ms: 1300, activa: 'centro' },
    { ms: 2200, centro: ['w4-mapa-despues', 'mapa'] },
  ]],
  ['Aparte, el pronóstico con datos públicos', [
    { ms: 1300, centro: ['w5-pronostico', 'pronostico'] },
    { ms: 2200, centro: ['w6-grafica', 'grafica'] },
  ]],
];
const MINIMO_TITULO = 2500;
const MINIMO = 15000;
const MAXIMO = 25000;

const letra = (paquete, familia) => `@font-face { font-family: ${familia}; font-weight: 100 900; src: url(${pathToFileURL(resolve(herramientas, `node_modules/@fontsource-variable/${paquete}/files/${paquete}-latin-wght-normal.woff2`))}); }`;
const LETRAS = letra('geologica', 'Geologica') + letra('instrument-sans', 'Instrumento');
const foto = (n) => pathToFileURL(resolve(salida, `${n}.png`));
/** Colores de web/src/tokens.css */
const ESTILO = `${LETRAS}
  * { box-sizing: border-box; margin: 0; }
  body { width: 900px; height: 536px; background: #e8eef2; color: #152533; font-family: Instrumento; position: relative; overflow: hidden; }
  .titulo { position: absolute; left: 24px; top: 18px; display: flex; align-items: center; gap: 14px; font: 650 27px Geologica; letter-spacing: -.02em; color: #0a2238; }
  .numero { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; background: #0c4a78; color: #fff; font-size: 22px; letter-spacing: 0; }
  .col { position: absolute; top: 76px; opacity: .42; }
  .col.activa { opacity: 1; }
  .col > p { height: 24px; text-align: center; font-size: 15px; font-weight: 600; color: #465a6a; }
  .col.activa > p { color: #0c4a78; font-weight: 700; }
  .marco { position: relative; height: 388px; border: 4px solid #cfdae2; border-radius: 16px; overflow: hidden; background: #fbfdfe; }
  .activa .marco { border-color: #e9b44c; }
  .barra { height: 24px; display: flex; align-items: center; gap: 6px; padding: 0 10px; background: #dde6ec; }
  .barra i { width: 8px; height: 8px; border-radius: 50%; background: #a9c2d4; }
  .vista { position: relative; overflow: hidden; }
  .vista img { position: absolute; max-width: none; }
  .pie { position: absolute; left: 24px; right: 24px; bottom: 12px; display: flex; justify-content: space-between; font-size: 14px; color: #465a6a; }`;

const telefono = (n) => `<div class="vista" style="height:380px"><img src="${foto(n)}" style="width:186px;left:0;top:0"></div>`;
function centro([n, recorte]) {
  if (!recorte) return `<div class="vista" style="height:380px;width:362px;margin:auto"><img src="${foto(n)}" style="width:362px;left:0;top:0"></div>`;
  const [x, y, ancho] = PANEL[recorte];
  const e = 420 / ancho;
  return `<div class="barra"><i></i><i></i><i></i></div><div class="vista" style="height:356px"><img src="${foto(n)}" style="width:${1024 * e}px;left:${-x * e}px;top:${-y * e}px"></div>`;
}
const columna = (donde, x, ancho, nombre, activa, dentro) =>
  `<div class="col ${donde === activa ? 'activa' : ''}" style="left:${x}px;width:${ancho}px"><p>${nombre}</p><div class="marco">${dentro}</div></div>`;

const puppeteer = createRequire(resolve(herramientas, 'package.json'))('puppeteer-core');
const navegador = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const pagina = await navegador.newPage();

async function pintar(html, width, height, archivo) {
  const hoja = resolve(salida, 'lienzo.html');
  writeFileSync(hoja, `<!doctype html><meta charset="utf-8">${html}`);
  await pagina.setViewport({ width, height });
  await pagina.goto(pathToFileURL(hoja).href, { waitUntil: 'load' });
  await pagina.evaluate(async () => {
    await document.fonts.ready;
    if ([...document.fonts].some((f) => f.status === 'error')) throw new Error('Falta una letra');
    for (const i of document.images) if (!i.naturalWidth) throw new Error(`Falta ${i.src}`);
  });
  await pagina.screenshot({ path: archivo });
}

const lista = [];
let e = {};
for (const [i, [titulo, trozos]] of PASOS.entries()) {
  for (const t of trozos) {
    e = { ...e, ...t };
    const enApp = !e.centro[1];
    const conMapa = e.centro[1] === 'mapa';
    const archivo = resolve(cuadros, `${String(lista.length + 1).padStart(2, '0')}.png`);
    await pintar(`<style>${ESTILO}</style>
      <div class="titulo"><span class="numero">${i + 1}</span>${titulo}</div>
      ${columna('izq', 24, 194, 'App ciudadana', e.activa, telefono(e.izq))}
      ${columna('centro', 236, 428, enApp ? 'App de supervisión' : 'Panel web', e.activa, centro(e.centro))}
      ${columna('der', 682, 194, 'App del técnico', e.activa, telefono(e.der))}
      <div class="pie"><span>Datos de campo simulados</span><span>${conMapa ? MAPA : ''}</span></div>`, 900, 536, archivo);
    lista.push([archivo, t.ms]);
  }
}

await pintar(`<style>${LETRAS}
    * { box-sizing: border-box; margin: 0; }
    body { width: 1280px; height: 640px; background: ${FONDO}; color: #f3f8fb; font-family: Instrumento; position: relative; overflow: hidden; }
    .texto { position: absolute; left: 64px; top: 92px; width: 470px; }
    .texto svg { width: 104px; height: 104px; display: block; }
    h1 { margin-top: 26px; font: 700 62px/1 Geologica; letter-spacing: -.03em; }
    .lema { margin-top: 20px; font-size: 32px; line-height: 1.25; }
    .pila { margin-top: 30px; font-size: 21px; line-height: 1.5; color: #a9c2d4; }
    .caja { position: absolute; overflow: hidden; border-radius: 16px; box-shadow: 0 18px 50px #0008; }
    .caja img { display: block; width: 100%; }
  </style>
  <div class="texto">${icono()}<h1>AEDEX El Oro</h1><p class="lema">Vigilancia del dengue en&nbsp;El&nbsp;Oro</p>
    <p class="pila">Ionic · Angular · NestJS · Spring Boot · Go<br>FastAPI · MongoDB · Redis · PostgreSQL</p></div>
  <div class="caja" style="left:640px;top:64px;width:680px"><img src="${foto('w7-provincia')}"></div>
  <div class="caja" style="left:560px;top:150px;width:236px;border:5px solid #0a2238"><img src="${foto('c1-tipo')}"></div>`, 1280, 640, resolve(img, 'vista-previa.png'));
await navegador.close();

// Una sola paleta para todo el GIF, sin tramado: así los cuadros no parpadean
const concat = resolve(salida, 'cuadros.txt');
writeFileSync(concat, lista.map(([a, ms]) => `file '${a.replaceAll('\\', '/')}'\nduration ${ms / 1000}\n`).join(''));
const gif = resolve(img, 'demo.gif');
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', concat, '-filter_complex',
  'split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', '-fps_mode', 'passthrough',
  '-final_delay', String(lista.at(-1)[1] / 10), '-loop', '0', '-map_metadata', '-1', gif], { stdio: 'inherit' });

// Lo que de verdad dura cada cuadro, leído del propio archivo (ffmpeg redondea a 40 ms)
const bytes = readFileSync(gif);
const leidos = [];
for (let p = 0; (p = bytes.indexOf(Buffer.from([0x21, 0xf9, 4]), p)) >= 0; p += 8) if (bytes[p + 7] === 0) leidos.push(bytes.readUInt16LE(p + 4) * 10);
if (leidos.length !== lista.length) throw new Error(`Salieron ${leidos.length} cuadros en vez de ${lista.length}`);
const total = leidos.reduce((s, x) => s + x, 0);
if (total < MINIMO || total > MAXIMO) throw new Error(`El GIF dura ${total / 1000} s`);
let k = 0;
for (const [titulo, trozos] of PASOS) {
  const dura = trozos.reduce((s) => s + leidos[k++], 0);
  if (dura < MINIMO_TITULO) throw new Error(`«${titulo}» está ${dura / 1000} s y no da tiempo a leerlo`);
  console.log(`${(dura / 1000).toFixed(2)} s  ${titulo}`);
}
const peso = (f) => `${(statSync(f).size / 1024).toFixed(0)} KB`;
if (statSync(gif).size > 5e6 || statSync(resolve(img, 'vista-previa.png')).size > 1e6) throw new Error('Pesa demasiado');
console.log(`demo.gif: ${lista.length} cuadros, ${total / 1000} s, ${peso(gif)}; vista-previa.png: ${peso(resolve(img, 'vista-previa.png'))}`);
