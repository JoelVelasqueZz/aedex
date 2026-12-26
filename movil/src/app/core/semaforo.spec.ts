import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { NIVELES } from '../ui/semaforo';
import {
  NOTA_COLOR, SemaforoServicio, esTemporadaDeLluvias, estimacionVencida, fraseFuturo, interpretarSemaforo, textoComparacion, textoDato, textoEsperado, textoIncertidumbre, textoRango, textosRazones,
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
    expect(NIVELES.verde.texto).toBe('Normal');
    expect([NIVELES.amarillo.texto, NIVELES.naranja.texto, NIVELES.rojo.texto]).toEqual(['Algo alto', 'Alto', 'Muy alto']);
    expect(NIVELES.rojo.frase).toBe('Hay muchos más casos de dengue de lo normal');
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
    expect(r[0].texto).toBe('El último dato supera lo que se vio en las mismas fechas de años anteriores.');
    expect(r[1].texto).toBe('Se espera que los casos suban en las próximas semanas.');
    expect(r[2].texto).toContain('temporada de lluvias');
  });

  it('compara los casos con lo habitual de la época', () => {
    const con = (casos: number) => textosRazones(lectura({ razones: [{ codigo: 'CASOS_VS_HABITUAL', casos, p25: 9, p75: 15, p90: 24 }] }), julio)[0].texto;
    expect(con(12)).toContain('es el normal para esta época del año.');
    expect(con(20)).toContain('es más alto de lo normal para esta época del año.');
    expect(con(30)).toContain('supera lo que se vio');
  });

  it('las lluvias entran a la lista solo de enero a mayo', () => {
    expect([0, 1, 2, 3, 4].every((m) => esTemporadaDeLluvias(new Date(2026, m, 10)))).toBe(true);
    expect([5, 6, 7, 8, 9, 10, 11].some((m) => esTemporadaDeLluvias(new Date(2026, m, 10)))).toBe(false);
    expect(textosRazones(lectura(), julio).some((r) => r.texto.includes('lluvias'))).toBe(false);
  });

  it('dice la incertidumbre aparte: datos preliminares o solo notificados', () => {
    expect(textoIncertidumbre(lectura())).toContain('todavía no está confirmado');
    expect(textoIncertidumbre(lectura({ preliminar: false, razones: [] }))).not.toContain('todavía no está confirmado');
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
    expect(con(90.4)).toBe('Se estiman cerca de 90 casos por semana, en promedio, del 6 al 19 de diciembre.');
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

describe('qué se espera, en una frase', () => {
  const hoy = new Date(2026, 11, 15);
  const con = (nivel: string, tendencia: string, casos: number, promedioPrevisto: number, extra: object = {}) =>
    fraseFuturo(
      lectura({
        nivel,
        razones: [{ codigo: 'CASOS_VS_HABITUAL', casos, p25: 3, p75: 18, p90: 24 }, { codigo: 'TENDENCIA', tendencia, promedioReciente: 52, promedioPrevisto }],
        pronostico: [{ anio: 2026, semana: 50, inferior: 1, superior: 400 }, { anio: 2026, semana: 51, inferior: 1, superior: 400 }],
        ...extra,
      }),
      hoy,
    );

  it('sube contra lo confirmado pero queda bajo el último dato: siguen altos, no «suben»', () => {
    expect(con('ROJO', 'SUBE', 106, 85)).toBe('Se espera que los casos sigan altos en las próximas semanas.');
    expect(con('NARANJA', 'ESTABLE', 106, 50)).toBe('Se espera que los casos sigan altos en las próximas semanas.');
  });

  it('dice que suben, bajan o se mantienen solo si también cuadra con el último dato', () => {
    expect(con('ROJO', 'SUBE', 60, 85)).toBe('Se espera que los casos suban en las próximas semanas.');
    expect(con('ROJO', 'BAJA', 106, 20)).toBe('Se espera que los casos bajen en las próximas semanas.');
    expect(con('ROJO', 'ESTABLE', 54, 52)).toBe('Se espera que los casos se mantengan en las próximas semanas.');
  });

  it('si las señales se contradicen o la estimación venció, no dice nada', () => {
    expect(con('VERDE', 'SUBE', 18, 12)).toBe('');
    expect(con('ROJO', 'BAJA', 30, 22)).toBe('Se espera que los casos bajen en las próximas semanas.');
    expect(con('AMARILLO', 'BAJA', 20, 22)).toBe('');
    expect(con('ROJO', 'SUBE', 106, 85, { pronostico: [{ anio: 2026, semana: 48, inferior: 1, superior: 400 }] })).toBe('');
    expect(fraseFuturo(lectura({ razones: [] }), hoy)).toBe('');
  });

  it('el último dato y la comparación van con palabras y fechas, sin número de semana', () => {
    expect(textoDato(lectura())).toEqual({ casos: '88 casos', cuando: 'en El Oro, del 29 de noviembre al 5 de diciembre' });
    expect(textoComparacion(lectura())).toContain('en promedio, 70 casos por semana');
    expect(textoComparacion(lectura({ razones: [] }))).toBe('');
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
