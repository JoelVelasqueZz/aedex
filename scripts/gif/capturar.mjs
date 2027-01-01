// Recorre la instalación LOCAL con datos de demostración y guarda las capturas del GIF.
// Uso, desde la raíz: node scripts/gif/capturar.mjs <carpeta con puppeteer-core> [--ensayo | --seguir | --vista]
// --ensayo recorre las pantallas sin enviar nada. --seguir retoma un recorrido cortado después de enviar
// el reporte: usa el de salida/registro.json y no crea otro. --vista repite solo el pronóstico y el mapa
// provincial, que no envían nada. Ver README.md.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { comparar } from './comprobar.mjs';
import { diferencia, ids, mongo, sql } from './datos.mjs';

const [herramientas, ...opciones] = process.argv.slice(2);
if (!herramientas) throw new Error('Falta la carpeta con node_modules (ver scripts/gif/README.md)');
const ensayo = opciones.includes('--ensayo');
const seguir = opciones.includes('--seguir');
const vista = opciones.includes('--vista');

const APP = process.env.APP_URL ?? 'http://localhost:8089';
const PANEL = process.env.PANEL_URL ?? 'http://127.0.0.1:8088';
const API = process.env.API_URL ?? 'http://localhost:8080';
for (const u of [APP, PANEL, API]) {
  if (!['localhost', '127.0.0.1'].includes(new URL(u).hostname)) throw new Error(`Solo se graba en local, no en ${u}`);
}

const OVITRAMPA = process.env.OVITRAMPA ?? 'SIM-MACHALA-EL-BOSQUE-04';
const CIUDADANA = { correo: 'maria.cueva@example.com', clave: 'DEMO_CLAVE_CIUDADANOS' };
const SUPERVISION = { correo: 'veronica.aguilar@example.com', clave: 'DEMO_CLAVE_SUPERVISORES' };
const TECNICO = { correo: 'jefferson.ramirez@example.com', clave: 'DEMO_CLAVE_TECNICOS' };
/** Punto inventado en el centro de Machala, para el reporte */
const PUNTO_REPORTE = { latitude: -3.2581, longitude: -79.9554, accuracy: 12 };

const archivoEnv = process.env.ENV_FILE ?? '.env';
const env = Object.fromEntries(readFileSync(archivoEnv, 'utf8').split(/\r?\n/).filter((l) => /^\w+=/.test(l))
  .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));

const fotos = resolve(process.env.FOTOS ?? 'datos-demo/fotos');
const FOTO_REPORTE = resolve(fotos, 'llanta-3.jpeg');
const FOTO_VISITA = resolve(fotos, 'ovitrampa-9.jpeg');
for (const f of [FOTO_REPORTE, FOTO_VISITA]) if (!existsSync(f)) throw new Error(`Falta ${f} (define FOTOS con la carpeta)`);

const distintos = Object.entries(await comparar()).filter(([, l]) => l.length).map(([s]) => s);
if (distintos.length) throw new Error(`Estos contenedores no son los de esta rama: ${distintos.join(', ')}`);
console.log('contenedores iguales a esta rama');

const salida = resolve(import.meta.dirname, 'salida');
mkdirSync(salida, { recursive: true });

// La ovitrampa elegida y el código QR que tag-service da para su etiqueta (no se crea otra)
const trampa = JSON.parse(mongo(`return db.getSiblingDB('inspection_db').trampas.findOne({ nombre: ${JSON.stringify(OVITRAMPA)}, estado: 'ACTIVO' })`));
if (!trampa) throw new Error(`No hay una ovitrampa activa ${OVITRAMPA}`);
const [lng, lat] = trampa.ubicacion.coordinates;
const etiqueta = sql('tag_db', `select id from etiqueta where objeto_id = '${trampa._id}' and canal = 'QR' and activa`);
const entrada = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: SUPERVISION.correo, password: env[SUPERVISION.clave] }) });
const qr = await fetch(`${API}/api/etiquetas/${etiqueta}/qr.png`, { headers: { authorization: `Bearer ${(await entrada.json()).accessToken}` } });
if (!qr.ok) throw new Error(`No se pudo pedir el QR (${qr.status})`);
const QR = `data:image/png;base64,${Buffer.from(await qr.arrayBuffer()).toString('base64')}`;

const puppeteer = createRequire(resolve(herramientas, 'package.json'))('puppeteer-core');
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const navegador = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

/** Una sesión aislada por persona. Con `movil`, tamaño de teléfono y la app como instalada. */
async function entrar(base, quien, { movil, punto, camara } = {}) {
  const contexto = await navegador.createBrowserContext();
  await contexto.overridePermissions(new URL(base).origin, ['geolocation', 'camera']);
  const p = await contexto.newPage();
  p.setDefaultTimeout(30000);
  const cdp = await p.createCDPSession();
  const medios = [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }];
  if (movil) {
    await p.setViewport({ width: 390, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await p.setUserAgent('Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36');
    medios.push({ name: 'display-mode', value: 'standalone' });
  } else {
    await p.setViewport({ width: 1024, height: 768, deviceScaleFactor: 1.5 });
  }
  await cdp.send('Emulation.setEmulatedMedia', { features: medios });
  if (punto) await p.setGeolocation(punto);
  if (camara) await p.evaluateOnNewDocument(camaraFalsa, QR, OVITRAMPA);
  await p.goto(`${base}/login`, { waitUntil: 'networkidle2' });
  await pausa(1500);
  if (p.url().includes('bienvenida')) {
    await pulsar(p, 'button', 'Saltar');
    await p.waitForFunction(() => location.pathname.includes('login'));
  }
  await p.waitForSelector('input[type=email]');
  await p.type('input[type=email]', quien.correo);
  await p.type('input[type=password]', env[quien.clave]);
  await p.click('button[type=submit]');
  await p.waitForFunction(() => !location.pathname.includes('login'));
  await pausa(2500);
  return { p, contexto };
}

/** La cámara del navegador es un lienzo con la etiqueta: primero a medio entrar y, al pedirlo, completa. */
function camaraFalsa(qr, nombre) {
  const imagen = new Image();
  imagen.src = qr;
  window.__etiquetaEntera = false;
  navigator.mediaDevices.getUserMedia = async () => {
    const lienzo = document.createElement('canvas');
    lienzo.width = lienzo.height = 720;
    const c = lienzo.getContext('2d');
    setInterval(() => {
      const x = window.__etiquetaEntera ? 140 : 500;
      c.fillStyle = '#54606a';
      c.fillRect(0, 0, 720, 720);
      c.fillStyle = '#fff';
      c.fillRect(x, 120, 440, 490);
      c.drawImage(imagen, x + 30, 150, 380, 380);
      c.fillStyle = '#152533';
      c.font = '600 24px sans-serif';
      c.textAlign = 'center';
      c.fillText(nombre, x + 220, 575);
    }, 60);
    return lienzo.captureStream(15);
  };
}

/** Pulsa el elemento visible de `selector` cuyo texto empieza así. */
async function pulsar(p, selector, texto) {
  const e = await p.waitForFunction((s, t) => [...document.querySelectorAll(s)].filter((n) => n.getClientRects().length)
    .findLast((n) => n.textContent.trim().startsWith(t) && !n.disabled), {}, selector, texto);
  await e.click();
  await pausa(700);
}

const ir = async ({ p }, ruta, espera = 2500) => {
  await p.goto(new URL(ruta, p.url()).href, { waitUntil: 'networkidle2' });
  await pausa(espera);
};

const ruta = (p) => p.evaluate(() => location.pathname);

/**
 * Guarda lo que se ve. `antesDe` recorta por encima de ese elemento. Falla si en el recorte hay un correo,
 * coordenadas o el dominio de producción.
 */
async function captura({ p }, nombre, { antesDe } = {}) {
  const { width, height } = p.viewport();
  const alto = antesDe ? Math.floor(await p.evaluate((s) => [...document.querySelectorAll(s)].find((n) => n.getClientRects().length).getBoundingClientRect().top, antesDe)) : height;
  const texto = await p.evaluate((h) => {
    const partes = [];
    const recorrer = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const rango = document.createRange();
    for (let n; (n = recorrer.nextNode()); ) {
      rango.selectNodeContents(n);
      const r = rango.getBoundingClientRect();
      if (r.width && r.bottom > 0 && r.top < h && n.parentElement.checkVisibility({ visibilityProperty: true })) partes.push(n.textContent);
    }
    return partes.join(' ');
  }, Math.min(alto, height));
  const prohibido = texto.match(/[\w.+-]+@[\w-]+\.\w+|-\d{1,3}\.\d{3,}|aedex\.app/);
  if (prohibido) throw new Error(`${nombre}: se vería «${prohibido[0].replace(/\d/g, '#')}»`);
  await p.screenshot({ path: resolve(salida, `${nombre}.png`), clip: { x: 0, y: await p.evaluate(() => scrollY), width, height: Math.min(alto, height) }, captureBeyondViewport: false });
  console.log('captura', nombre);
}

async function conArchivo(p, archivo, selector, texto) {
  const [elegir] = await Promise.all([p.waitForFileChooser(), pulsar(p, selector, texto)]);
  await elegir.accept([archivo]);
}

async function esperar(que, comprobar, segundos = 60) {
  for (let i = 0; i < segundos; i++) {
    if (await comprobar()) return;
    await pausa(1000);
  }
  throw new Error(`No llegó: ${que}`);
}

/** Sin señal de verdad: la página y su service worker. */
async function senal({ p, contexto }, hay) {
  await p.setOfflineMode(!hay);
  for (const t of contexto.targets().filter((t) => t.type() === 'service_worker')) {
    const s = await t.createCDPSession();
    await s.send('Network.enable');
    await s.send('Network.emulateNetworkConditions', { offline: !hay, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  }
}

const anterior = seguir ? JSON.parse(readFileSync(resolve(salida, 'registro.json'), 'utf8'))['inspection_db/reportes_ciudadanos'] : null;
if (seguir && !anterior?.length) throw new Error('No hay un reporte anterior que retomar');

const antes = ids();
const nuevos = (coleccion) => diferencia(antes, ids())[coleccion] ?? [];
const MAPA = `/mapa?lat=${lat}&lng=${lng}&etiqueta=${encodeURIComponent('El Bosque, ovitrampa 4')}`;

async function pronosticoYProvincia(supervision) {
  await ir(supervision, '/pronostico', 5000);
  await captura(supervision, 'w5-pronostico');
  // La gráfica es el svg más grande de la página
  await supervision.p.evaluate(() => {
    const area = (n) => n.getBoundingClientRect().width * n.getBoundingClientRect().height;
    [...document.querySelectorAll('svg')].sort((a, b) => area(b) - area(a))[0].scrollIntoView({ block: 'end' });
    scrollBy(0, 40);
  });
  await pausa(1500);
  await captura(supervision, 'w6-grafica');
  await ir(supervision, '/mapa', 9000);
  await captura(supervision, 'w7-provincia');
}

/** El recorrido completo, en el orden del GIF. */
async function recorrer(supervision) {
  const ciudadana = await entrar(APP, CIUDADANA, { movil: true, punto: PUNTO_REPORTE });
  const tecnico = await entrar(APP, TECNICO, { movil: true, punto: { latitude: lat, longitude: lng, accuracy: 8 }, camara: true });
  await captura(tecnico, 't1-ruta');
  if (!seguir) {
    await ir(supervision, '/reportes');
    await captura(supervision, 'w0-reportes');

    // 1. La ciudadanía reporta
    await ir(ciudadana, '/ciudadano/reportar');
    await pulsar(ciudadana.p, 'button.opcion', 'Llanta');
    await captura(ciudadana, 'c1-tipo');
    await pulsar(ciudadana.p, 'ion-footer button', 'Siguiente');
    await ciudadana.p.waitForSelector('.medida.bien');
    await conArchivo(ciudadana.p, FOTO_REPORTE, 'button', 'Tomar foto');
    await ciudadana.p.waitForSelector('img.foto');
    await pausa(1200);
    await captura(ciudadana, 'c2-foto');
    await pulsar(ciudadana.p, 'ion-footer button', 'Siguiente');
    if (ensayo) {
      await captura(ciudadana, 'c3-enviado');
    } else {
      await pulsar(ciudadana.p, 'ion-footer button', 'Enviar reporte');
      await ciudadana.p.waitForFunction(() => location.pathname.includes('mis-reportes'));
      await esperar('el reporte', () => nuevos('inspection_db/reportes_ciudadanos').length);
      await pausa(3000);
      await captura(ciudadana, 'c3-enviado');
    }

    // 2. Llega al panel
    await ir(supervision, '/reportes');
    await captura(supervision, 'w1-reportes');
    await supervision.p.click('tr[data-abre] button');
    await supervision.p.waitForFunction(() => [...document.querySelectorAll('app-panel-lateral img')].some((i) => i.complete && i.naturalWidth));
    await pausa(1200);
    await captura(supervision, 'w2-detalle');
  }

  // 3. Supervisión lo revisa en la app
  const movil = await entrar(APP, SUPERVISION, { movil: true });
  // El detalle solo se abre desde la bandeja: en el ensayo, uno que ya existe
  await pulsar(movil.p, '.ui-linea', ensayo ? 'Canaleta' : 'Llanta');
  await movil.p.waitForFunction(() => [...document.querySelectorAll('ion-content img')].some((i) => i.complete && i.naturalWidth));
  await pausa(1200);
  await captura(movil, 's1-detalle', { antesDe: 'p.coordenadas' });
  if (!ensayo) await pulsar(movil.p, 'button', 'Tomar para revisión');
  await pausa(2000);
  await captura(movil, 's2-revision', { antesDe: 'p.coordenadas' });

  // El mapa, antes de la visita
  await ir(supervision, MAPA, 9000);
  await captura(supervision, 'w3-mapa-antes');

  // 4 y 5. QR y visita sin señal
  await pulsar(tecnico.p, 'ion-tab-button', 'Escanear');
  await senal(tecnico, false);
  await pausa(1500);
  await pulsar(tecnico.p, 'button', 'Escanear código QR');
  await pausa(2500);
  if ((await ruta(tecnico.p)) !== '/escanear') throw new Error('El código se leyó antes de tiempo');
  await captura(tecnico, 't2-escanear');
  await tecnico.p.evaluate(() => (window.__etiquetaEntera = true));
  await tecnico.p.waitForFunction(() => location.pathname.startsWith('/inspeccion/'));
  await pausa(2000);
  await pulsar(tecnico.p, 'button.opcion', 'Con agua');
  for (const digito of ['2', '4']) await tecnico.p.click(`.ui-teclado__tecla[aria-label="${digito}"]`);
  await conArchivo(tecnico.p, FOTO_VISITA, 'button', 'Tomar foto');
  await tecnico.p.waitForSelector('ul.fotos img');
  await tecnico.p.evaluate(() => [...document.querySelectorAll('[data-campo="estado"]')].at(-1).scrollIntoView({ block: 'start' }));
  await pausa(1500);
  await captura(tecnico, 't3-conteo');
  await pulsar(tecnico.p, 'ion-footer button', 'Enviar inspección');
  if (ensayo) {
    await pulsar(tecnico.p, 'ion-alert button', 'Seguir editando');
    await senal(tecnico, true);
    await ir(tecnico, '/pendientes');
    await captura(tecnico, 't4-cola');
    await captura(tecnico, 't5-enviado');
  } else {
    await pulsar(tecnico.p, 'ion-alert button', 'Enviar');
    await tecnico.p.waitForFunction(() => location.pathname === '/ruta');
    await pulsar(tecnico.p, 'ion-tab-button', 'Cola');
    await pausa(1500);
    if (nuevos('inspection_db/inspecciones').length) throw new Error('La visita llegó al servidor estando sin señal');
    await captura(tecnico, 't4-cola');

    // 6. Vuelve la señal
    await senal(tecnico, true);
    await esperar('la visita', () => nuevos('inspection_db/inspecciones').length);
    await pausa(3000);
    await captura(tecnico, 't5-enviado');
    await esperar('el conteo de huevos', () => nuevos('vectortrack_epi/conteos_huevos').length);
  }

  // 7. El mapa, después
  await ir(supervision, MAPA, 9000);
  await captura(supervision, 'w4-mapa-despues');
}

try {
  const supervision = await entrar(PANEL, SUPERVISION);
  if (!vista) await recorrer(supervision);
  await pronosticoYProvincia(supervision); // 8
} finally {
  await navegador.close();
  // Lo creado queda anotado aunque el recorrido falle a medias: es lo que enseña limpiar.mjs
  const creados = diferencia(antes, ids());
  if (Object.keys(creados).length) {
    const archivo = resolve(salida, 'registro.json');
    const registro = existsSync(archivo) ? JSON.parse(readFileSync(archivo, 'utf8')) : {};
    for (const [c, l] of Object.entries(creados)) registro[c] = [...new Set([...(registro[c] ?? []), ...l])];
    writeFileSync(archivo, JSON.stringify(registro, null, 2));
    console.log('creado:', Object.fromEntries(Object.entries(creados).map(([c, l]) => [c, l.length])));
  } else {
    console.log('no se creó nada en las bases');
  }
}
