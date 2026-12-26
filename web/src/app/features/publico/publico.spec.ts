import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { rutas } from '../../app.routes';
import { sinSesion } from '../../core/guards';
import { Sesion } from '../../core/sesion';
import { Simulado } from '../../core/simulado';
import { token } from '../../testing/pruebas';
import { Publico } from './publico';

const API = 'http://127.0.0.1:8080/api/publico';
const cuadro = (x: number) => [[[[x, -3], [x + 0.1, -3], [x + 0.1, -3.1], [x, -3.1], [x, -3]]]];
const TERRITORIO = {
  relieve: { oeste: -80.5, sur: -4, este: -79, norte: -3, ancho: 2, alto: 2, pasoM: 1, maximoM: 1 },
  atribucion: { relieve: '', cantones: '' },
  cantones: [{ id: 'machala', nombre: 'Machala', poligonos: cuadro(-80) }, { id: 'chilla', nombre: 'Chilla', poligonos: cuadro(-79.6) }],
};
const MAPA = {
  origen: 'SIMULADO', desde: '2026-11-22', hasta: '2026-12-19', minimo: 5,
  cantones: [{ canton: 'Machala', nivel: '2' }, { canton: 'Chilla', nivel: 'sin' }],
  parroquias: [{ codigo: '070150', nombre: 'Machala', canton: 'Machala', nivel: '1' }, { codigo: '070152', nombre: 'El Retiro', canton: 'Machala', nivel: 'sin' }],
};
const CONTORNOS = {
  fuente: 'CONALI', licencia: 'CC BY 4.0',
  parroquias: [{ id: '070150', nombre: 'Machala', canton: 'Machala', poligonos: cuadro(-80) }, { id: '070152', nombre: 'El Retiro', canton: 'Machala', poligonos: cuadro(-79.9) }],
};
const TENDENCIA = {
  origen: 'REAL', provincia: 'EL_ORO',
  semanas: [{ semana: '2026-42', inicio: '2026-10-18', casos: 60, preliminar: false }, { semana: '2026-45', inicio: '2026-11-08', casos: 66, preliminar: false }, { semana: '2026-46', inicio: '2026-11-15', casos: 63, preliminar: true }, { semana: '2026-47', inicio: '2026-11-22', casos: 96, preliminar: true }],
  comparacion: { semanas: ['2026-42', '2026-43', '2026-44', '2026-45'], casos: 280, casosPeriodoAnterior: 200, porcentaje: 40 },
  fechaCorte: '2026-11-28', fuentes: ['MSP del Ecuador, gacetas vectoriales'],
};

describe('portada pública', () => {
  let api: HttpTestingController;
  const preparar = () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => TERRITORIO })));
    TestBed.configureTestingModule({ providers: [provideRouter(rutas), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  describe('a dónde lleva cada dirección', () => {
    beforeEach(preparar);
    const elige = () => TestBed.runInInjectionContext(() => sinSesion({}, [], undefined as never));

    it('sin sesión, `/` es la portada y se llega también desde una ruta desconocida', async () => {
      const h = await RouterTestingHarness.create();
      expect(await h.navigateByUrl('/')).toBeInstanceOf(Publico);
      expect(await h.navigateByUrl('/no-existe')).toBeInstanceOf(Publico);
      expect(TestBed.inject(Router).url).toBe('/');
    });

    it('sin sesión, lo del panel sigue pidiendo entrar', async () => {
      const h = await RouterTestingHarness.create();
      for (const ruta of ['/mapa', '/alertas', '/inspecciones', '/usuarios']) {
        await h.navigateByUrl(ruta);
        expect(TestBed.inject(Router).url).toBe(`/login?volver=${encodeURIComponent(ruta)}`);
      }
    });

    it('con sesión, `/` sigue siendo el Resumen', () => {
      expect(elige()).toBe(true);
      TestBed.inject(Sesion).usar(token({ rol: 'SUPERVISOR' }));
      expect(elige()).toBe(false);
    });
  });

  describe('contenido', () => {
    let vista: ComponentFixture<Publico>;
    const el = () => vista.nativeElement as HTMLElement;
    const texto = () => el().textContent!.replace(/\s+/g, ' ');
    const boton = (nombre: string) => [...el().querySelectorAll('button')].find((b) => b.textContent!.trim() === nombre)!;
    const asentar = async () => {
      await new Promise((r) => setTimeout(r));
      await vista.whenStable();
    };
    const crear = async (tendencia: object | null = TENDENCIA, mapa: object | null = MAPA) => {
      preparar();
      vista = TestBed.createComponent(Publico);
      for (const [que, cuerpo] of [['tendencia', tendencia], ['mapa', mapa]] as const) {
        const p = api.expectOne(`${API}/${que}`);
        if (cuerpo) p.flush(cuerpo);
        else p.flush({}, { status: 503, statusText: 'x' });
      }
      await asentar();
    };

    it('dice cómo van los casos, qué es real y qué simulado, y deja entrar y leer la privacidad', async () => {
      await crear();
      expect(texto()).toContain('Del 18 de octubre al 14 de noviembre de 2026, los casos iban en aumento: 280, frente a 200 en las 4 semanas anteriores. Es lo último confirmado.');
      expect(texto()).toContain('Dato real');
      expect(texto()).toContain('Dato simulado');
      expect(texto()).toContain('Desde el 15 de noviembre, los datos pueden cambiar.');
      expect(texto()).toContain('hasta el 28 de noviembre de 2026');
      expect(texto()).toContain('Ante síntomas, acude a un centro de salud');
      expect(el().querySelector('a.principal')!.getAttribute('href')).toBe('/login');
      expect(el().querySelector('footer a')!.getAttribute('href')).toBe('/privacidad');
      // La descarga de la app se hará con el despliegue: no se promete aquí
      expect(texto()).not.toMatch(/descarg|apk/i);
    });

    it('el aviso de simulado no se apaga con la etiqueta SIMULADO', async () => {
      await crear();
      TestBed.inject(Simulado).usar(false);
      await asentar();
      expect(texto()).toContain('Dato simulado');
      expect(texto()).toContain('Datos simulados, del 22 de noviembre al 19 de diciembre');
    });

    it('empieza en Cantones, y al elegir uno dice su nivel; uno sin datos no parece cero', async () => {
      await crear();
      expect(boton('Cantones').getAttribute('aria-selected')).toBe('true');
      api.expectNone(`${API}/contornos`);
      const [machala, chilla] = [...el().querySelectorAll<SVGPathElement>('path.zona')];
      expect(machala.getAttribute('aria-label')).toBe('Machala: hasta la mitad de las ovitrampas leídas tenía huevos');
      machala.dispatchEvent(new Event('click'));
      await asentar();
      expect(el().querySelector('.lectura')!.textContent).toContain('Machala: hasta la mitad');
      chilla.dispatchEvent(new Event('click'));
      await asentar();
      expect(el().querySelector('.lectura')!.textContent).toContain('Chilla: sin datos');
      expect(chilla.getAttribute('fill')).toBe('url(#trama-publica)');
      // Con el puntero quieto sobre una zona, el teclado manda
      chilla.dispatchEvent(new Event('pointerenter'));
      machala.dispatchEvent(new Event('focus'));
      await asentar();
      expect(el().querySelector('.lectura')!.textContent).toContain('Machala: hasta la mitad');
    });

    it('en Parroquias pide los contornos una vez y explica el mínimo', async () => {
      await crear();
      boton('Parroquias').click();
      api.expectOne(`${API}/contornos`).flush(CONTORNOS);
      await asentar();
      expect(texto()).toContain('desde 5 ovitrampas leídas');
      expect(texto()).toContain('Sin datos suficientes');
      boton('Ver como tabla').click();
      await asentar();
      const filas = [...el().querySelectorAll('app-mapa-publico tbody tr')].map((f) => [...f.children].map((c) => c.textContent!.trim()));
      expect(filas).toEqual([['Machala', 'Hasta 1 de cada 4'], ['El Retiro (Machala)', 'Sin datos suficientes']]);
      boton('Cantones').click();
      boton('Parroquias').click();
      api.expectNone(`${API}/contornos`);
    });

    it('si un bloque falla, el otro sigue y se puede reintentar', async () => {
      await crear(null);
      expect(el().querySelectorAll('[role=alert]')).toHaveLength(1);
      expect(el().querySelector('.situacion')).toBeNull();
      expect(el().querySelectorAll('path.zona')).toHaveLength(2);
      boton('Reintentar').click();
      api.expectOne(`${API}/tendencia`).flush(TENDENCIA);
      await asentar();
      expect(el().querySelector('[role=alert]')).toBeNull();
      expect(texto()).toContain('los casos iban en aumento');
    });

    it('sin comparación reciente no dice si suben o bajan', async () => {
      await crear({ ...TENDENCIA, comparacion: null });
      expect(texto()).not.toMatch(/en aumento|a la baja|estables/);
    });

    it('las fechas de la frase salen de las semanas comparadas, no de hoy ni de la fecha de corte', async () => {
      const semanas = [{ semana: '2026-52', inicio: '2026-12-27', casos: 5, preliminar: false }, { semana: '2027-03', inicio: '2027-01-17', casos: 5, preliminar: false }, { semana: '2027-04', inicio: '2027-01-24', casos: 9, preliminar: true }];
      const comparacion = { semanas: ['2026-52', '2027-01', '2027-02', '2027-03'], casos: 20, casosPeriodoAnterior: 40, porcentaje: -50 };
      await crear({ ...TENDENCIA, semanas, comparacion, fechaCorte: '2027-01-30' });
      expect(el().querySelector('.situacion')!.textContent).toContain('Del 27 de diciembre de 2026 al 23 de enero de 2027, los casos iban a la baja');
    });
  });
});
