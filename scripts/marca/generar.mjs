// Genera todos los iconos a partir de marca.mjs. Uso: node scripts/marca/generar.mjs <carpeta de puppeteer-core> <ruta de Chrome>
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { icono } from './marca.mjs';

const [desde, chrome] = process.argv.slice(2);
const puppeteer = createRequire(`${desde}/package.json`)('puppeteer-core');
const raiz = fileURLToPath(new URL('../../', import.meta.url));
const nav = await puppeteer.launch({ executablePath: chrome, headless: 'new' });
const pagina = await nav.newPage();

async function png(svg, lado) {
  await pagina.setViewport({ width: lado, height: lado });
  await pagina.setContent(`<style>*{margin:0}svg{display:block;width:${lado}px;height:${lado}px}</style>${svg}`);
  return Buffer.from(await pagina.screenshot({ omitBackground: true }));
}
/** Un .ico con PNG dentro. */
const ico = (imagenes) => {
  const cabeza = Buffer.alloc(6 + 16 * imagenes.length);
  cabeza.writeUInt16LE(1, 2);
  cabeza.writeUInt16LE(imagenes.length, 4);
  let sitio = cabeza.length;
  imagenes.forEach(([lado, datos], i) => {
    const e = 6 + 16 * i;
    cabeza[e] = cabeza[e + 1] = lado;
    cabeza.writeUInt16LE(1, e + 4);
    cabeza.writeUInt16LE(32, e + 6);
    cabeza.writeUInt32LE(datos.length, e + 8);
    cabeza.writeUInt32LE(sitio, e + 12);
    sitio += datos.length;
  });
  return Buffer.concat([cabeza, ...imagenes.map(([, d]) => d)]);
};
const guardar = (ruta, datos) => writeFileSync(raiz + ruta, datos);

const chico = icono({ curvas: false, escala: 1.55 });
const cuadrado = icono({ radio: 0 });
guardar('web/public/favicon.svg', chico);
guardar('web/public/favicon.ico', ico(await Promise.all([16, 32, 48].map((l) => l)).then(async (ls) => { const r = []; for (const l of ls) r.push([l, await png(chico, l)]); return r; })));
guardar('web/public/apple-touch-icon.png', await png(cuadrado, 180));
guardar('web/public/icono-192.png', await png(icono(), 192));
guardar('web/public/icono-512.png', await png(icono(), 512));
guardar('movil/src/assets/icon/favicon.png', await png(chico, 64));

guardar('movil/assets/icon-only.svg', cuadrado);
guardar('movil/assets/icon-foreground.svg', icono({ fondo: false, escala: 0.98 }));
guardar('movil/assets/icon-background.svg', icono({ radio: 0 }).replace(/<g clip-path[\s\S]*<\/g><\/g>/, ''));
for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  const res = `movil/android/app/src/main/res/mipmap-${d}/`;
  guardar(`${res}ic_launcher.png`, await png(icono(), 48 * k));
  guardar(`${res}ic_launcher_round.png`, await png(icono({ radio: 32, escala: 1.12 }), 48 * k));
  // El primer plano adaptable: Android recorta a su gusto los bordes de 108 dp
  guardar(`${res}ic_launcher_foreground.png`, await png(icono({ fondo: false, escala: 0.98 }), 108 * k));
}
await nav.close();
