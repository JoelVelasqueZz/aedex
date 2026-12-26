import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Canton } from '../core/canton';
import { Parroquias } from '../core/parroquias';
import { Alertas } from './alertas/alertas';
import { Inspecciones } from './inspecciones/inspecciones';
import { Mapa } from './mapa/mapa';
import { Ovitrampas } from './ovitrampas/ovitrampas';
import { Resumen } from './resumen/resumen';

/** Machala con una urbana (dos ovitrampas), una en el resto de la cabecera y El Retiro con otra; Pasaje fuera. */
const caja = (o: number, s: number, lado = 0.02) => ({ type: 'Polygon', coordinates: [[[o, s], [o + lado, s], [o + lado, s + lado], [o, s + lado], [o, s]]] });
const urbana = { codigo: 'u1', nombre: 'Puerto Bolívar', etiqueta: 'Puerto Bolívar' };
const oficial = (codigo: string, nombre: string, etiqueta: string, canton: string, urbanas: object[] = []) => ({ codigo, nombre, etiqueta, canton, cabecera: !!urbanas.length, area_km2: 1, urbanas });
const LISTA = {
  fuentes: { oficiales: { fuente: 'Ministerio de Gobierno (CONALI)', licencia: 'CC BY 4.0', edicion: '2026' }, urbanas: { fuente: 'Prefectura de El Oro', licencia: 'no declarada por la fuente; información pública (LOTAIP 2023)' } },
  parroquias: [oficial('070150', 'Machala', 'Machala (cabecera)', 'Machala', [urbana]), oficial('070152', 'El Retiro', 'El Retiro', 'Machala'), oficial('070153', 'Vacía', 'Vacía', 'Machala'), oficial('070950', 'Pasaje', 'Pasaje', 'Pasaje')],
};
const contorno = (id: string, capa: string, nombre: string, etiqueta: string, canton: string, geometry: object) => ({ type: 'Feature', id, geometry, properties: { capa, nombre, etiqueta, canton } });
const CONTORNOS = [
  contorno('070150', 'oficial', 'Machala', 'Machala (cabecera)', 'Machala', caja(-79.97, -3.27, 0.03)),
  contorno('070152', 'oficial', 'El Retiro', 'El Retiro', 'Machala', caja(-79.9, -3.33)),
  contorno('070950', 'oficial', 'Pasaje', 'Pasaje', 'Pasaje', caja(-79.82, -3.34)),
  contorno('u1', 'urbana', 'Puerto Bolívar', 'Puerto Bolívar', 'Machala', caja(-79.97, -3.27, 0.01)),
];
const T = [
  { n: 'A', z: 'z1', p: '070150', u: 'u1', c: 'Machala', xy: [-79.965, -3.265], huevos: 30 },
  { n: 'B', z: 'z1', p: '070150', u: 'u1', c: 'Machala', xy: [-79.966, -3.266], huevos: 0 },
  { n: 'C', z: 'z1', p: '070150', u: undefined, c: 'Machala', xy: [-79.95, -3.25], huevos: 12 },
  { n: 'D', z: 'z2', p: '070152', u: undefined, c: 'Machala', xy: [-79.89, -3.32], huevos: 7 },
  { n: 'E', z: 'z3', p: '070950', u: undefined, c: 'Pasaje', xy: [-79.81, -3.33], huevos: 9 },
];
const ZONAS = [{ id: 'z1', nombre: 'Centro (simulado)', parroquia: 'Machala' }, { id: 'z2', nombre: 'Retiro (simulado)', parroquia: 'Machala' }, { id: 'z3', nombre: 'Pasaje (simulado)', parroquia: 'Pasaje' }];
const FECHA = '2026-12-08T13:00:00Z';
const punto = (coordinates: number[]) => ({ type: 'Point', coordinates });
const FOCOS = T.filter((t) => t.huevos).map((t) => ({ type: 'Feature', id: `f-${t.n}`, geometry: punto(t.xy), properties: { capa: 'focos', source: 'SIMULADO', ovitrampa_id: t.n, barrio_id: `b-${t.z}`, canton: t.c, fecha: FECHA, huevos: t.huevos } }));
const GEOBASE = {
  type: 'FeatureCollection', simulado: true, aviso: 'Simulados.',
  features: [
    ...ZONAS.map((z, i) => ({ type: 'Feature', id: `b-${z.id}`, geometry: caja([-79.97, -79.9, -79.82][i], [-3.27, -3.33, -3.34][i]), properties: { capa: 'barrios', source: 'SIMULADO', nombre: z.nombre, canton: z.parroquia } })),
    ...T.map((t) => ({ type: 'Feature', id: t.n, geometry: punto(t.xy), properties: { capa: 'ovitrampas', source: 'SIMULADO', barrio_id: `b-${t.z}`, canton: t.c } })),
    ...FOCOS,
  ],
};
const DENSIDAD = ZONAS.map((z) => ({ barrio_id: `b-${z.id}`, nombre: z.nombre, canton: z.parroquia, area_km2: 1, focos: 1, huevos: 1, viviendas: 0, ovitrampas: 1, ovitrampas_con_focos: 1, focos_por_km2: 1, huevos_por_km2: 1 }));
const alerta = (id: string, objeto_id: string | undefined, zona_id: string) => ({ id, regla: objeto_id ? 'OVITRAMPA_POSITIVA' : 'ZONA_REINCIDENTE', severidad: 'ALTA', objeto_id, zona_id, huevos: 30, mensaje: `Alerta ${id}`, ocurrida_en: FECHA, creada_en: FECHA });
const ALERTAS = [alerta('a', 'id-A', 'z1'), alerta('c', 'id-C', 'z1'), alerta('zona', undefined, 'z1'), alerta('d', 'id-D', 'z2'), alerta('e', 'id-E', 'z3')];
const conteo = (codigo: string, cual: (t: (typeof T)[number]) => boolean) => {
  const l = T.filter(cual);
  return { codigo, ovitrampas: l.length, leidas: l.length, positivas: l.filter((t) => t.huevos).length, inspecciones: l.length, huevos: l.reduce((s, t) => s + t.huevos, 0) };
};
const INTERVENCIONES = [
  { id: 'i1', barrio_id: 'b-z1', zona_id: 'z1', barrio: 'Centro (simulado)', canton: 'Machala', tipo: 'LARVICIDA', fecha: FECHA },
  { id: 'i2', barrio_id: 'b-z2', zona_id: 'z2', barrio: 'Retiro (simulado)', canton: 'Machala', tipo: 'ELIMINACION_CRIADEROS', fecha: '2026-11-24T13:00:00Z' },
];

describe('La parroquia de la barra en cada pantalla', () => {
  let vista: ComponentFixture<unknown>;
  let api: HttpTestingController;
  let pedidas: string[];
  let sinUrbanas: boolean;
  let sinFocos: boolean;
  const el = () => vista.nativeElement as HTMLElement;
  const todos = (s: string) => [...el().querySelectorAll<HTMLElement>(s)];
  const texto = () => el().textContent!.replace(/\s+/g, ' ');
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista?.whenStable();
  };

  const cuerpo = (url: URL): object => {
    const q = url.searchParams;
    const ruta = url.pathname.replace('/api/', '');
    const zonas = q.get('zona_id')?.split(',');
    switch (ruta) {
      case 'parroquias': return sinUrbanas ? { fuentes: { ...LISTA.fuentes, urbanas: null }, parroquias: LISTA.parroquias.map((p) => ({ ...p, urbanas: [] })) } : LISTA;
      case 'parroquias/geojson': return { features: CONTORNOS.filter((c) => !sinUrbanas || c.properties.capa === 'oficial') };
      case 'parroquias/resumen': return { parroquias: LISTA.parroquias.map((p) => ({ ...conteo(p.codigo, (t) => t.p === p.codigo), urbanas: p.urbanas.length ? [conteo('u1', (t) => t.u === 'u1')] : [] })) };
      case 'trampas': return q.get('estado') ? [] : T.map((t) => ({ objeto_id: `id-${t.n}`, nombre: t.n, tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: t.z, ubicacion: punto(t.xy), parroquia_id: t.p, urbana_id: t.u }));
      case 'objetos': return T.map((t) => ({ id: `id-${t.n}`, nombre: t.n, estado: 'ACTIVO', zona_id: t.z, ubicacion: punto(t.xy), instalado_en: null, lote_qr_id: null }));
      case 'objetos/lotes': return [];
      case 'zonas': return ZONAS;
      case 'notificaciones/umbrales': return { media: 20, alta: 50 };
      case 'notificaciones': {
        const items = q.get('severidad') === 'ALTA' || !q.get('severidad') ? ALERTAS.filter((a) => !zonas || zonas.includes(a.zona_id)) : [];
        return { items, total: items.length };
      }
      case 'geolab/geojson': return q.get('capas') === 'focos' ? { ...GEOBASE, features: sinFocos ? [] : FOCOS } : sinFocos ? { ...GEOBASE, features: GEOBASE.features.filter((f) => !f.id.startsWith('f-')) } : GEOBASE;
      case 'geolab/barrios/densidad': return { datos: DENSIDAD };
      case 'geolab/intervenciones': return { datos: INTERVENCIONES };
      case 'inspecciones': return T.filter((t) => !q.get('parroquia') || t.p === q.get('parroquia') || t.u === q.get('parroquia')).map((t) => ({
        id: `i-${t.n}`, objeto_id: `id-${t.n}`, tipo: 'OVITRAMPA', zona_id: t.z, canal: 'QR', timestamp: FECHA, gps: punto(t.xy),
        validacion: { firma_ok: true, manual: false, en_geocerca: true, distancia_m: 1 }, formulario: { estado: 'CON_AGUA', huevos: t.huevos }, fotos: [], capturada_offline: false, recibido_en: FECHA }));
      default: return {};
    }
  };
  /** Contesta todo lo pendiente hasta que no salga nada más; `ms` deja pasar lo que se pide después. */
  const atender = async (ms = 0) => {
    await new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 8; i++) {
      await asentar();
      const lista = api.match(() => true).filter((p) => !p.cancelled);
      if (!lista.length) return;
      for (const p of lista) {
        const url = new URL(p.request.urlWithParams);
        pedidas.push(url.pathname + url.search);
        const b = cuerpo(url);
        if (/ranking|cobertura|participacion/.test(url.pathname)) p.flush({}, { status: 503, statusText: 'x' });
        else p.flush(b, Array.isArray(b) ? { headers: { 'X-Total-Count': String(b.length) } } : {});
      }
    }
  };
  const crear = async (pantalla: Type<unknown>, codigo: string) => {
    pedidas = [];
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    TestBed.inject(Canton).elegir('machala');
    void TestBed.inject(Parroquias).cargar();
    TestBed.inject(Parroquias).elegir(codigo);
    vista = TestBed.createComponent(pantalla);
    vista.autoDetectChanges();
    await atender();
  };
  const elegir = async (codigo: string, ms = 0) => {
    TestBed.inject(Parroquias).elegir(codigo);
    await atender(ms);
  };

  beforeEach(() => {
    sinUrbanas = sinFocos = false;
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T15:00:00Z') });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('Inspecciones pide la parroquia al servidor y lo dice', async () => {
    await crear(Inspecciones, 'u1');
    expect(todos('tbody tr')).toHaveLength(2);
    expect(texto()).toContain('Solo Puerto Bolívar, la parroquia urbana elegida en la barra (forma parte de su cabecera)');
    await elegir('070150');
    expect(todos('tbody tr')).toHaveLength(3);
    await elegir('');
    expect(todos('tbody tr')).toHaveLength(5);
    expect(texto()).not.toContain('elegida en la barra');
  });

  it('Ovitrampas muestra solo las suyas, y sin ninguna dice «Sin ovitrampas»', async () => {
    await crear(Ovitrampas, '070150');
    expect(todos('tbody tr')).toHaveLength(3);
    await elegir('070152');
    expect(todos('tbody tr')).toHaveLength(1);
    await elegir('070153');
    expect(todos('tbody tr')).toHaveLength(0);
    expect(texto()).toContain('Sin ovitrampas.');
  });

  it('Alertas deja las de sus ovitrampas y las de sus zonas, y nunca pide las de toda la provincia', async () => {
    await crear(Alertas, 'u1');
    const ids = () => todos('.lista li').map((l) => l.dataset['id']).sort();
    expect(ids()).toEqual(['a', 'zona']);
    await elegir('070150');
    expect(ids()).toEqual(['a', 'c', 'zona']);
    pedidas = [];
    await elegir('070153');
    expect(ids()).toEqual([]);
    expect(pedidas.filter((p) => p.startsWith('/api/notificaciones?'))).toEqual([]);
  });

  it('Resumen cuenta los focos, la cobertura y las alertas de la parroquia', async () => {
    await crear(Resumen, 'u1');
    const titulo = () => el().querySelector('h1')!.textContent!.replace(/\s/g, ' ');
    expect(titulo()).toContain('1 foco en Puerto Bolívar');
    const [huevos, cobertura, alertas] = todos('app-tarjeta-indicador').map((t) => t.textContent!.replace(/\s+/g, ' '));
    expect(huevos).toContain('Huevos30');
    expect(cobertura).toContain('2 de 2');
    expect(alertas).toContain('altas2');
    await elegir('070150');
    expect(titulo()).toContain('2 focos en Machala (cabecera)');
    await elegir('070153');
    expect(titulo()).toContain('Vacía: sin ovitrampas');
    expect(todos('app-tarjeta-indicador').map((t) => t.textContent).join()).toContain('Sin ovitrampas');
  });

  it('Resumen lista las intervenciones del lugar, marcadas como simuladas', async () => {
    await crear(Resumen, '');
    await atender(650);
    expect(texto()).toContain('Intervenciones');
    expect(texto()).not.toMatch(/intervenci[oó]n(es)? simulada/i);
    expect(todos('app-lista-intervenciones li').map((l) => l.textContent)).toEqual(['Aplicación de larvicida en Centro, 8 de diciembre, Machala', 'Eliminación de criaderos en Retiro, 24 de noviembre, Machala']);
    await elegir('070152');
    expect(todos('app-lista-intervenciones li')).toHaveLength(1);
  });

  const filas = () => todos('app-por-parroquia :is(tbody, tfoot) tr').map((f) => [...f.children].map((c) => c.textContent!.trim()).join(' '));

  it('Mapa: tabla por parroquia que suma el cantón sin contar dos veces las urbanas', async () => {
    await crear(Mapa, '');
    await atender(650);
    expect(filas()).toEqual(['Machala (cabecera) 3 3 2', 'Puerto Bolívar 2 2 1', 'El Retiro 1 1 1', 'Vacía Sin ovitrampas', 'Todo el cantón 4 4 3']);
    expect(todos('path.parroquia.oficial')).toHaveLength(2);
    expect(todos('path.parroquia.urbana')).toHaveLength(1);
    expect(todos('.punto-focos')).toHaveLength(3);
    todos('app-por-parroquia tbody button')[1].click();
    await atender();
    expect(todos('.punto-focos')).toHaveLength(1);
    expect(todos('path.parroquia.actual')).toHaveLength(1);
    expect(filas()).toHaveLength(5); // la tabla sigue entera, para comparar
    await elegir('070153');
    expect(todos('.punto')).toHaveLength(0);
    expect(texto()).toContain('Vacía: sin ovitrampas.');
  });

  const boton = (t: string) => todos('button').find((b) => b.textContent!.trim() === t);
  const nombres = () => todos('app-rotulos-cantones .etiqueta strong').map((e) => e.textContent!.trim()).sort();

  it('Mapa: el cantón se ve primero por parroquias; las calles, al pedirlas', async () => {
    await crear(Mapa, '');
    await atender(650);
    // Todas rellenas y con nombre; la cabecera dividida lo deja a sus urbanas
    expect(todos('path.parroquia.rellena')).toHaveLength(3);
    expect(nombres()).toEqual(['El Retiro', 'Puerto Bolívar']);
    expect(el().querySelector('app-por-parroquia')!.closest('[hidden]')).toBeNull();
    boton('Ver calles')!.click();
    await atender();
    expect(todos('path.parroquia')).toHaveLength(3);
    expect(todos('path.parroquia.rellena')).toHaveLength(0);
    expect(nombres()).toEqual(['El Retiro', 'Puerto Bolívar']);
    boton('Ver parroquias')!.click();
    await atender();
    expect(todos('path.parroquia.rellena')).toHaveLength(3);
  });

  it('Mapa: el primer toque resalta la parroquia y el segundo baja a sus calles', async () => {
    await crear(Mapa, '');
    await atender(650);
    const toque = () => todos('app-rotulos-cantones [data-id=u1]')[0].click();
    toque();
    await atender();
    expect(TestBed.inject(Parroquias).elegida()?.codigo).toBe('u1');
    expect(todos('app-rotulos-cantones [data-id=u1]')[0].getAttribute('aria-pressed')).toBe('true');
    expect(boton('Ver calles')).toBeTruthy();
    toque();
    await atender();
    expect(boton('Ver calles')).toBeUndefined();
    expect(todos('path.parroquia.actual')).toHaveLength(1);
  });

  it('Mapa: en las calles cada parroquia lleva el tono de la lista, y al elegir una las demás se atenúan', async () => {
    await crear(Mapa, '');
    await atender(650);
    const tono = (e: Element) => /zona-\d+/.exec(e.getAttribute('class')!)?.[0];
    const enLista = todos('app-por-parroquia td i, app-por-parroquia th i').map(tono);
    boton('Ver calles')!.click();
    await atender();
    const enCalles = todos('path.parroquia.velo').map(tono);
    expect(new Set(enCalles).size).toBe(enCalles.length);
    expect(enLista.filter((t) => enCalles.includes(t))).toHaveLength(enCalles.length);
    expect(todos('path.parroquia.apagada')).toHaveLength(0);
    await elegir('070152');
    expect(todos('path.parroquia.actual')).toHaveLength(1);
    expect(todos('path.parroquia.apagada')).toHaveLength(2);
  });

  it('Mapa: si las calles pasan a OpenStreetMap lo dice y conserva el tono oscuro', async () => {
    localStorage.setItem('vt-panel-preferencias', JSON.stringify({ mapaBase: 'oscuro' }));
    await crear(Mapa, '');
    await atender(650);
    boton('Ver calles')!.click();
    await atender(650);
    const lienzo = todos('.lienzo')[0];
    expect(lienzo.className).toContain('calles-oscuras');
    expect(lienzo.classList.contains('respaldo')).toBe(false);
    todos('.leaflet-tile-pane img').slice(0, 4).forEach((i) => i.dispatchEvent(new Event('error')));
    await atender();
    expect(lienzo.classList.contains('respaldo')).toBe(true);
    expect(lienzo.classList.contains('calles-oscuras')).toBe(true);
    expect(todos('.mensaje').map((m) => m.textContent).join()).toContain('Las calles se muestran con OpenStreetMap');
  });

  it('Mapa: dentro de un cantón hay una sola leyenda y las semanas empiezan plegadas, a un toque', async () => {
    await crear(Mapa, '');
    await atender(650);
    expect(todos('.leyenda-corta')).toHaveLength(1);
    expect(todos('.caja-muelle .leyenda')).toHaveLength(0);
    const asa = todos('.asa-muelle')[0];
    expect(asa.getAttribute('aria-expanded')).toBe('false');
    asa.click();
    await atender();
    expect(asa.getAttribute('aria-expanded')).toBe('true');
    TestBed.inject(Canton).elegir('el-oro');
    await atender();
    expect(todos('.leyenda-corta')).toHaveLength(0);
    expect(todos('.caja-muelle .leyenda')).toHaveLength(1);
    expect(todos('.asa-muelle')[0].getAttribute('aria-expanded')).toBe('true');
  });

  it('Mapa: al volver a la provincia no queda parroquia elegida, tampoco al entrar otra vez', async () => {
    await crear(Mapa, 'u1');
    await atender(650);
    boton('Toda la provincia')!.click();
    await atender();
    expect(TestBed.inject(Parroquias).elegida()).toBeNull();
    TestBed.inject(Canton).elegir('machala');
    await atender();
    expect(TestBed.inject(Parroquias).elegida()).toBeNull();
    expect(todos('path.parroquia.actual')).toHaveLength(0);
    expect(boton('Ver calles')).toBeTruthy();
  });

  it('Mapa: una ovitrampa con huevos sin foco simulado se marca, y no dice «sin focos»', async () => {
    sinFocos = true;
    await crear(Mapa, 'u1');
    await atender(650);
    expect(filas()[1]).toBe('Puerto Bolívar 2 2 1');
    expect(texto()).not.toContain('sin focos en este periodo');
    expect(todos('.punto-focos')).toHaveLength(1);
  });

  it('Mapa: distingue las dos fuentes y marca las intervenciones como simuladas', async () => {
    await crear(Mapa, '');
    await atender(650);
    expect(texto()).toContain('Parroquia (oficial, CONALI)');
    expect(texto()).toContain('Parroquia urbana (Prefectura de El Oro)');
    expect(texto()).toContain('Cada cabecera cantonal incluye sus parroquias urbanas');
    expect(el().querySelector('.leaflet-control-attribution')!.textContent).toContain('Urbanas: Prefectura de El Oro (LOTAIP 2023)');
    expect(texto()).toContain('Intervención: Aplicación de larvicida en Centro, 8 de diciembre.');
    expect(todos('.semana .accion')).toHaveLength(2);
    expect(todos('.semana[aria-label*="Intervención:"]')).toHaveLength(2);
  });

  it('sin la capa de la Prefectura todo sigue con las oficiales, con los mismos totales', async () => {
    sinUrbanas = true;
    await crear(Mapa, '');
    await atender(650);
    expect(filas()).toEqual(['Machala (cabecera) 3 3 2', 'El Retiro 1 1 1', 'Vacía Sin ovitrampas', 'Todo el cantón 4 4 3']);
    expect(todos('path.parroquia.urbana')).toHaveLength(0);
    expect(texto()).not.toContain('Prefectura');
  });
});
