import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChipSeveridad } from './chip-severidad';
import { EncabezadoPagina } from './encabezado-pagina';
import { Esqueleto } from './esqueleto';
import { EstadoError } from './estado-error';
import { EstadoVacio } from './estado-vacio';
import { Icono } from './icono';
import { Pestanas } from './pestanas';
import { TablaFiltros } from './tabla-filtros';
import { TarjetaGrafico } from './tarjeta-grafico';
import { TarjetaIndicador } from './tarjeta-indicador';
import { TarjetaPlegable } from './tarjeta-plegable';

async function crear<T>(tipo: Type<T>, entradas: Record<string, unknown>) {
  const vista: ComponentFixture<T> = TestBed.createComponent(tipo);
  for (const [k, v] of Object.entries(entradas)) vista.componentRef.setInput(k, v);
  await vista.whenStable();
  const el = vista.nativeElement as HTMLElement;
  return { vista, el, texto: () => el.textContent!.replace(/\s+/g, ' ').trim() };
}

describe('Componentes base', () => {
  it('icono: decorativo si no tiene etiqueta, con nombre si la tiene', async () => {
    const mudo = await crear(Icono, { nombre: 'mapa' });
    expect(mudo.el.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    const nombrado = await crear(Icono, { nombre: 'cerrar', etiqueta: 'Cerrar' });
    expect(nombrado.el.querySelector('svg')!.getAttribute('aria-label')).toBe('Cerrar');
    expect(nombrado.el.querySelector('svg')!.hasAttribute('aria-hidden')).toBe(false);
  });

  it.each([
    ['CRITICA', 'Crítica'],
    ['ALTA', 'Alta'],
    ['MEDIA', 'Media'],
    ['BAJA', 'Baja'],
  ])('chip %s: texto «%s» y tantos pasos llenos como su gravedad', async (severidad, nombre) => {
    const { el, texto } = await crear(ChipSeveridad, { severidad });
    expect(texto()).toBe(nombre);
    expect(el.querySelector(`svg[data-forma="${severidad}"]`)).toBeTruthy();
    // Se distingue sin ver el color: de uno a cuatro pasos
    expect(el.querySelectorAll('rect')).toHaveLength(4);
    expect(el.querySelectorAll('rect.lleno')).toHaveLength({ BAJA: 1, MEDIA: 2, ALTA: 3, CRITICA: 4 }[severidad]!);
  });

  it('tarjeta de indicador: valor, cambio, promedio y fuente', async () => {
    const { texto } = await crear(TarjetaIndicador, { titulo: 'Focos', valor: 12, anterior: 9, promedio: 7.5, fuente: 'Geobase', simulado: true });
    expect(texto()).toContain('Focos');
    expect(texto()).toContain('12');
    expect(texto()).toContain('3 más que la semana anterior');
    expect(texto()).toContain('Promedio de semanas anteriores: 7,5');
    expect(texto()).toContain('Fuente: Geobase');
    expect(texto()).toContain('SIMULADO');
  });

  it.each([
    [5, 9, '4 menos que la semana anterior'],
    [9, 9, 'Igual que la semana anterior'],
    [9, null, 'Sin semana anterior para comparar'],
  ])('tarjeta de indicador: %i frente a %s', async (valor, anterior, frase) => {
    const { texto } = await crear(TarjetaIndicador, { titulo: 'Focos', valor, anterior, fuente: 'x' });
    expect(texto()).toContain(frase);
    expect(texto()).not.toContain('Promedio');
  });

  it('tarjeta de indicador: carga, error con reintento y vacío', async () => {
    const { vista, el, texto } = await crear(TarjetaIndicador, { titulo: 'Focos', estado: 'cargando', fuente: 'x' });
    expect(el.querySelector('[role=status]')).toBeTruthy();
    let reintentos = 0;
    vista.componentInstance.reintentar.subscribe(() => reintentos++);
    vista.componentRef.setInput('estado', 'error');
    await vista.whenStable();
    el.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    expect(reintentos).toBe(1);
    vista.componentRef.setInput('estado', 'vacio');
    await vista.whenStable();
    expect(texto()).toContain('Sin datos');
  });

  it('estado vacío: ilustración decorativa, título y texto', async () => {
    const { el, texto } = await crear(EstadoVacio, { titulo: 'Sin alertas', texto: 'Nada que revisar.' });
    expect(el.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('h3')!.textContent).toBe('Sin alertas');
    expect(texto()).toContain('Nada que revisar.');
  });

  it('esqueleto y estado de error se anuncian', async () => {
    expect((await crear(Esqueleto, {})).el.querySelector('[role=status]')!.textContent).toContain('Cargando');
    expect((await crear(EstadoError, { mensaje: 'Falló' })).el.querySelector('[role=alert]')!.textContent).toContain('Falló');
  });

  it('encabezado: sobretítulo, h1 y etiqueta SIMULADO solo si se pide', async () => {
    const con = await crear(EncabezadoPagina, { titulo: 'Resumen', sobretitulo: 'Semana 49', simulado: true });
    expect(con.el.querySelector('h1')!.textContent).toBe('Resumen');
    expect(con.texto()).toContain('Semana 49');
    expect(con.texto()).toContain('SIMULADO');
    expect((await crear(EncabezadoPagina, { titulo: 'Usuarios' })).texto()).not.toContain('SIMULADO');
  });

  it('gráfico: título, contenido solo cuando hay datos y fuente', async () => {
    const { el, texto } = await crear(TarjetaGrafico, { titulo: 'Huevos por semana', fuente: 'Geobase', estado: 'vacio' });
    expect(el.querySelector('h2')!.textContent).toBe('Huevos por semana');
    expect(texto()).toContain('Sin datos');
    expect(texto()).toContain('Fuente: Geobase');
  });

  it('gráfico plegable: se abre y se cierra pulsando en cualquier punto de la fila, no solo en el título', async () => {
    const { vista, el } = await crear(TarjetaGrafico, { titulo: 'Cómo se calcula', fuente: 'x', plegable: true, resumen: 'Método y fuentes' });
    const boton = el.querySelector('.plegar')!;
    const cuerpo = el.querySelector<HTMLElement>('.cuerpo')!;
    for (const zona of ['.plegar', '.resumen', '.flecha', 'header']) {
      for (const abierta of [true, false]) {
        el.querySelector(zona)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await vista.whenStable();
        expect([zona, boton.getAttribute('aria-expanded'), cuerpo.hidden]).toEqual([zona, String(abierta), !abierta]);
      }
    }
  });

  it('tabla: filtra sin distinguir mayúsculas y dice cuando no queda nada', async () => {
    const { vista, el, texto } = await crear(TablaFiltros, {
      titulo: 'Inspecciones',
      columnas: [{ clave: 'zona', titulo: 'Zona' }, { clave: 'huevos', titulo: 'Huevos', numerica: true }],
      filas: [{ zona: 'Centro', huevos: 40 }, { zona: 'Norte', huevos: 3 }],
    });
    expect(el.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(el.querySelector('caption')!.textContent).toContain('Inspecciones');
    const campo = el.querySelector<HTMLInputElement>('input[type=search]')!;
    expect(el.querySelector(`label[for="${campo.id}"]`)).toBeTruthy();
    const buscar = async (q: string) => {
      campo.value = q;
      campo.dispatchEvent(new Event('input'));
      await vista.whenStable();
    };
    await buscar('norte');
    expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
    await buscar('zzz');
    expect(texto()).toContain('Ninguna fila coincide');
  });

  it('tarjeta plegable: botón con aria-expanded, estado y chip de activo', async () => {
    const { vista, el, texto } = await crear(TarjetaPlegable, { titulo: 'Huevos', resumen: '20 o más', activo: true });
    const boton = el.querySelector('button')!;
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(texto()).toContain('20 o más');
    expect(texto()).toContain('Activo');
    boton.click();
    await vista.whenStable();
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('[hidden]')).toBeNull();
  });

  it('pestañas: rol, seleccionada y flechas del teclado', async () => {
    const { vista, el } = await crear(Pestanas, {
      opciones: [{ id: 'capas', texto: 'Capas' }, { id: 'filtros', texto: 'Filtros' }],
      activa: 'capas',
      nombre: 'Panel del mapa',
    });
    const tabs = [...el.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1]);
    tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await vista.whenStable();
    expect(vista.componentInstance.activa()).toBe('filtros');
    tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await vista.whenStable();
    expect(vista.componentInstance.activa()).toBe('capas');
  });
});
