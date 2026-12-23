import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { NIVELES } from '../ui/semaforo';
import {
  NOTA_COLOR, SemaforoServicio, esTemporadaDeLluvias, estimacionVencida, interpretarSemaforo, textoEsperado, textoIncertidumbre, textoRango, textosRazones,
} from './semaforo';

const respuesta = (extra: Record<string, unknown> = {}) => ({
  provincia: 'EL_ORO', nivel: 'ROJO', anio: 2026, semana: 48, fechaInicio: '2026-11-29', preliminar: true, casos: 88,
  referencia: { p25: 9, p75: 15, p90: 24, anios: 8 },
  razones: [
    { codigo: 'CASOS_VS_HABITUAL', casos: 88, p25: 9, p75: 15, p90: 24 },
    { codigo: 'TENDENCIA', tendencia: 'SUBE', promedioReciente: 70, promedioPrevisto: 90 },
    { codigo: 'PRELIMINAR' },
  ],
  pronostico: [{ anio: 2026, semana: 49, inferior: 70.4, superior: 99 }, { anio: 2026, semana: 50, inferior: 72, superior: 110.2 }],
  nivelPanel: 'MEDIO', oni: null, datosHasta: '2026-12-12', desactualizado: false, semanasSinDato: 3,
  ...extra,
});
const lectura = (extra: Record<string, unknown> = {}) => interpretarSemaforo(respuesta(extra))!;

describe('los cuatro niveles', () => {
  it('cada nivel dice su nombre con texto y nivel de agua propios: el color nunca va solo', () => {
    const niveles = (['verde', 'amarillo', 'naranja', 'rojo', 'sin-datos'] as const).map((n) => NIVELES[n]);
    expect(new Set(niveles.map((n) => n.texto)).size).toBe(5);
    expect(new Set(niveles.map((n) => n.llenado)).size).toBe(5);
    expect(NIVELES.verde.texto).toBe('Dentro de lo habitual');
    expect(NIVELES.rojo.texto).toBe('Muy por encima de lo habitual');
    expect(NIVELES['sin-datos'].texto).toBe('Sin datos recientes');
  });

  it('la respuesta del servidor se traduce a cada nivel de la app', () => {
    for (const [api, app] of [['VERDE', 'verde'], ['AMARILLO', 'amarillo'], ['NARANJA', 'naranja'], ['ROJO', 'rojo']]) {
      expect(lectura({ nivel: api }).nivel).toBe(app);
    }
  });
});

describe('interpretarSemaforo', () => {
  it('sin datos, sin semana o con un nivel desconocido no pinta ningún color', () => {
    expect(interpretarSemaforo({ nivel: 'SIN_DATOS', motivo: 'x' })).toBeNull();
    expect(interpretarSemaforo(respuesta({ nivel: 'MORADO' }))).toBeNull();
    expect(interpretarSemaforo(respuesta({ semana: undefined }))).toBeNull();
    for (const basura of [null, undefined, 'x', 5, []]) expect(interpretarSemaforo(basura)).toBeNull();
  });

  it('descarta las razones mal formadas y junta el rango de las semanas previstas', () => {
    const s = lectura({ razones: [{ codigo: 'CASOS_VS_HABITUAL' }, { codigo: 'TENDENCIA', tendencia: 'RARA' }, { codigo: 'NUEVA' }, null, { codigo: 'PRELIMINAR' }] });
    expect(s.razones).toEqual([{ codigo: 'PRELIMINAR' }]);
    expect(s.rango).toEqual({ inferior: 70, superior: 110, semanas: 2 });
    expect(lectura({ pronostico: [] }).rango).toBeNull();
    expect([s.diasPrevistos, lectura({ pronostico: [{ inferior: 1, superior: 2 }] }).diasPrevistos]).toEqual(['6 dic al 19 dic', '']);
  });
});

describe('«¿Por qué este color?»', () => {
  const enero = new Date(2026, 0, 15);
  const julio = new Date(2026, 6, 15);

  it('da tres razones como máximo, con frases completas', () => {
    const r = textosRazones(lectura(), enero);
    expect(r).toHaveLength(3);
    expect(r[0].texto).toBe('Se notificaron 88 casos en la provincia esta semana. Supera lo que se vio en la misma semana de años anteriores.');
    expect(r[1].texto).toBe('Se espera que los casos suban en las próximas semanas.');
    expect(r[2].texto).toContain('temporada de lluvias');
  });

  it('compara los casos con lo habitual de la época', () => {
    const con = (casos: number) => textosRazones(lectura({ razones: [{ codigo: 'CASOS_VS_HABITUAL', casos, p25: 9, p75: 15, p90: 24 }] }), julio)[0].texto;
    expect(con(12)).toContain('Es lo habitual para esta época del año.');
    expect(con(20)).toContain('Es más de lo habitual para esta época del año.');
    expect(con(30)).toContain('Supera lo que se vio');
  });

  it('las lluvias entran a la lista solo de enero a mayo', () => {
    expect([0, 1, 2, 3, 4].every((m) => esTemporadaDeLluvias(new Date(2026, m, 10)))).toBe(true);
    expect([5, 6, 7, 8, 9, 10, 11].some((m) => esTemporadaDeLluvias(new Date(2026, m, 10)))).toBe(false);
    expect(textosRazones(lectura(), julio).some((r) => r.texto.includes('lluvias'))).toBe(false);
  });

  it('dice la incertidumbre aparte: datos preliminares o solo notificados', () => {
    expect(textoIncertidumbre(lectura())).toContain('datos preliminares');
    expect(textoIncertidumbre(lectura({ preliminar: false, razones: [] }))).not.toContain('preliminares');
    expect(textoIncertidumbre(lectura({ preliminar: false, razones: [] }))).toContain('puede cambiar');
  });

  it('el rango es una frase de estimación y la nota aclara que no es el nivel del panel', () => {
    expect(textoRango(lectura())).toBe('Entre 70 y 110 casos por semana en la provincia.');
    expect(textoRango(lectura({ pronostico: [{ inferior: 40, superior: 40 }] }))).toBe('Cerca de 40 casos por semana en la provincia.');
    expect(textoRango(lectura({ pronostico: [] }))).toBeNull();
    expect(NOTA_COLOR).toContain('No es el nivel de riesgo que usa el equipo de supervisión');
  });

  it('el valor esperado sale solo si el servicio lo manda y cae dentro de su rango', () => {
    const con = (promedioPrevisto?: number) => textoEsperado(lectura({ razones: [{ codigo: 'TENDENCIA', tendencia: 'SUBE', promedioPrevisto }] }));
    expect(con(90.4)).toBe('Cerca de 90 casos por semana en la provincia.');
    expect([con(), con(500), con(3)]).toEqual([null, null, null]);
    expect(textoEsperado(lectura({ pronostico: [] }))).toBeNull();
  });

  it('una estimación vencida no se da por actual, ni en las razones', () => {
    const [vigente, vencida] = [new Date(2026, 11, 15), new Date(2027, 0, 12)]; // cubre hasta la semana 50
    expect([estimacionVencida(lectura(), vigente), estimacionVencida(lectura(), vencida)]).toEqual([false, true]);
    expect(textosRazones(lectura(), vigente).some((r) => r.texto.includes('Se espera'))).toBe(true);
    expect(textosRazones(lectura(), vencida).some((r) => r.texto.includes('Se espera'))).toBe(false);
  });
});

describe('SemaforoServicio', () => {
  let servicio: SemaforoServicio;
  let backend: HttpTestingController;
  const URL = '/api/ml/semaforo?provincia=EL_ORO';

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(SemaforoServicio);
    backend = TestBed.inject(HttpTestingController);
  });

  const pedir = async (cuerpo: unknown, estado = 200) => {
    const p = servicio.cargar();
    // Antes de pedir a la red, lee lo guardado: la petición sale un instante después
    let peticion!: ReturnType<typeof backend.expectOne>;
    await vi.waitFor(() => void (peticion = backend.expectOne(URL)));
    if (estado === 200) peticion.flush(cuerpo as object);
    else peticion.flush('x', { status: estado, statusText: 'x' });
    await p;
  };

  it('200: queda listo y lo guarda para la próxima vez', async () => {
    await pedir(respuesta());
    expect(servicio.estado()).toBe('listo');
    expect(servicio.datos()?.nivel).toBe('rojo');
    expect(JSON.parse((await Preferences.get({ key: 'semaforo-ultimo' })).value!).crudo.semana).toBe(48);
  });

  it('503: el modelo aún no calcula el semáforo, se dice «sin datos» y no se pinta un color', async () => {
    await pedir(null, 503);
    expect(servicio.estado()).toBe('sin-modelo');
    expect(servicio.datos()).toBeNull();
  });

  it('con más de seis semanas sin datos se dice «sin datos recientes»', async () => {
    await pedir(respuesta({ desactualizado: true, semanasSinDato: 9 }));
    expect(servicio.estado()).toBe('sin-datos');
    expect(servicio.datos()).toBeNull();
  });

  it('sin señal muestra lo último que vio y de cuándo es', async () => {
    await Preferences.set({ key: 'semaforo-ultimo', value: JSON.stringify({ crudo: respuesta({ nivel: 'AMARILLO' }), guardadoEn: '2026-12-18T10:00:00.000Z' }) });
    await pedir(null, 500);
    expect(servicio.estado()).toBe('error');
    expect(servicio.datos()?.nivel).toBe('amarillo');
    expect(servicio.sinConexion()).toBe(true);
    expect(servicio.visto()?.toISOString()).toBe('2026-12-18T10:00:00.000Z');
  });

  it('sin señal y sin nada guardado, es un error con código', async () => {
    await pedir(null, 500);
    expect(servicio.estado()).toBe('error');
    expect(servicio.datos()).toBeNull();
    expect(servicio.codigo()).toBe('E-500');
  });
});
