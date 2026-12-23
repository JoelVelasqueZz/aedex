import { provideHttpClient } from '@angular/common/http';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Login } from '../features/login/login';
import { popup } from '../features/mapa/dibujo';
import { Elemento } from '../features/mapa/tipos';
import { SinAcceso } from '../features/sin-acceso/sin-acceso';
import { EncabezadoPagina } from '../ui/encabezado-pagina';
import { TarjetaGrafico } from '../ui/tarjeta-grafico';
import { TarjetaIndicador } from '../ui/tarjeta-indicador';
import { Simulado, quitarSufijoSimulado } from './simulado';

const PIE = 'Demo académica · reportes e inspecciones simulados';

async function crear<T>(tipo: Type<T>, entradas: Record<string, unknown> = {}) {
  const vista: ComponentFixture<T> = TestBed.createComponent(tipo);
  for (const [k, v] of Object.entries(entradas)) vista.componentRef.setInput(k, v);
  await vista.whenStable();
  return (vista.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
}

const conValor = (mostrar: boolean) => {
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient()] });
  const simulado = TestBed.inject(Simulado);
  simulado.usar(mostrar);
  return simulado;
};

describe('interruptor de la etiqueta: lectura', () => {
  const responder = (r: () => Promise<Response>) => vi.spyOn(globalThis, 'fetch').mockImplementation(r);
  const json = (cuerpo: unknown, status = 200) => async () => new Response(JSON.stringify(cuerpo), { status });
  const leido = async () => {
    const s = TestBed.inject(Simulado);
    await s.cargar();
    return s.visible();
  };
  afterEach(() => vi.restoreAllMocks());

  it('pide /api/config al gateway y con false oculta la etiqueta', async () => {
    const pedida = responder(json({ mostrarEtiquetaSimulado: false }));
    expect(await leido()).toBe(false);
    expect(pedida.mock.calls[0][0]).toBe('http://127.0.0.1:8080/api/config');
  });

  it.each([
    ['true', json({ mostrarEtiquetaSimulado: true })],
    ['un cuerpo sin el campo', json({})],
    ['un 503', json({ mostrarEtiquetaSimulado: false }, 503)],
    ['sin conexión', async () => Promise.reject(new TypeError('sin red'))],
    ['algo que no es JSON', async () => new Response('<html>', { status: 200 })],
  ])('con %s la etiqueta se muestra', async (_, respuesta) => {
    responder(respuesta as () => Promise<Response>);
    expect(await leido()).toBe(true);
  });
});

describe.each([true, false])('interruptor de la etiqueta en %s', (mostrar) => {
  const esperado = (texto: string) => expect(texto.includes('SIMULADO')).toBe(mostrar);

  it('encabezado, indicador y gráfico siguen al interruptor, con la fuente siempre', async () => {
    conValor(mostrar);
    esperado(await crear(EncabezadoPagina, { titulo: 'Resumen', simulado: true }));
    for (const tipo of [TarjetaIndicador, TarjetaGrafico] as Type<unknown>[]) {
      const texto = await crear(tipo, { titulo: 'Focos', fuente: 'Geobase', simulado: true });
      esperado(texto);
      expect(texto).toContain('Fuente: Geobase');
    }
  });

  it('un dato real nunca se etiqueta', async () => {
    conValor(mostrar);
    expect(await crear(TarjetaGrafico, { titulo: 'Casos', fuente: 'MSP' })).not.toContain('SIMULADO');
    expect(await crear(TarjetaIndicador, { titulo: 'Casos', fuente: 'MSP' })).not.toContain('SIMULADO');
  });

  it('el login y «Sin acceso» llevan el pie; el login no enseña datos, así que no lleva etiqueta', async () => {
    conValor(mostrar);
    const login = await crear(Login);
    expect(login).not.toContain('SIMULADO');
    expect(login).toContain(PIE);
    expect(await crear(SinAcceso)).toContain(PIE);
    expect(await crear(SinAcceso)).toContain('Entrar con otra cuenta');
  });

  it('el popup del mapa no repite la etiqueta: basta la de la pantalla', () => {
    conValor(mostrar);
    const caja = popup(
      { id: 'viv-1', properties: { capa: 'viviendas', source: 'SIMULADO', barrio_id: 'b1' } } as unknown as Elemento,
      new Map([['b1', '<b>Centro</b> (simulado)']]),
    );
    expect(caja.textContent).toBe('Vivienda viv-1<b>Centro</b>');
    expect(caja.querySelector('b')).toBeNull();
  });

  it('nombre() solo quita el sufijo cuando la etiqueta está oculta', () => {
    const simulado = conValor(mostrar);
    expect(simulado.nombre('Centro (simulado)')).toBe(mostrar ? 'Centro (simulado)' : 'Centro');
    expect(simulado.nombre('El Oro')).toBe('El Oro');
    expect(quitarSufijoSimulado('Centro (simulado)')).toBe('Centro');
  });
});
