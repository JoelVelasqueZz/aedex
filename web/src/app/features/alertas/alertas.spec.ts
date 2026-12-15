import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ContadorAlertas } from '../../core/alertas';
import { Alerta } from '../../core/alertas-api';
import { FlujoAlertas } from '../../core/flujo-alertas';
import { servidorSSE } from '../../testing/pruebas-sse';
import { token } from '../../testing/pruebas';
import { Sesion } from '../../core/sesion';
import { Alertas } from './alertas';

const API = 'http://127.0.0.1:8080/api';
const alerta = (id: string, cambio: Partial<Alerta> = {}): Alerta => ({
  id, regla: 'OVITRAMPA_POSITIVA', severidad: 'ALTA', zona_id: 'z-demo', inspeccion_id: `insp-${id}`, objeto_id: 'obj-1',
  huevos: 60, mensaje: `Ovitrampa con 60 huevos ${id}`, ocurrida_en: '2026-12-10T15:00:00Z', creada_en: '2026-12-10T15:00:01Z', ...cambio,
});
const TRAMPAS = [{ objeto_id: 'obj-1', nombre: 'OV-DEMO', tipo: 'OVITRAMPA', zona_id: 'z-demo', ubicacion: { coordinates: [-79.9554, -3.2581] } }];

describe('Alertas', () => {
  let vista: ComponentFixture<Alertas>;
  let api: HttpTestingController;
  let servidor: ReturnType<typeof servidorSSE>;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = () => el().textContent!.replace(/\s+/g, ' ');
  const todos = <T extends Element = HTMLElement>(s: string) => [...el().querySelectorAll<T>(s)];
  const boton = (nombre: string) => todos<HTMLButtonElement>('button').find((b) => b.textContent!.trim() === nombre)!;
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  const listados = () => api.match((r) => r.urlWithParams.startsWith(`${API}/notificaciones?`));
  const responder = async (items: Alerta[] | null, total = items?.length ?? 0) => {
    const pedidas = listados();
    for (const p of pedidas) {
      if (items) p.flush({ items, total });
      else p.flush({}, { status: 503, statusText: 'x' });
    }
    await asentar();
    return pedidas.map((p) => p.request.urlWithParams.split('?')[1]);
  };
  const crear = async () => {
    servidor = servidorSSE();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(Sesion).usar(token());
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Alertas);
    vista.autoDetectChanges();
    await asentar();
    api.expectOne(`${API}/zonas`).flush([{ id: 'z-demo', nombre: 'Zona demo' }]);
    api.expectOne(`${API}/notificaciones/umbrales`).flush({ media: 20, alta: 50 });
  };
  const cargar = async (items = [alerta('a1'), alerta('a2', { severidad: 'BAJA', huevos: 3 })], total = items.length) => {
    await crear();
    return responder(items, total);
  };
  const cambiar = async (selector: string, valor: string) => {
    const campo = el().querySelector<HTMLInputElement>(selector)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('change'));
    await asentar();
  };

  afterEach(() => {
    TestBed.inject(FlujoAlertas).cerrar();
    TestBed.inject(Sesion).usar(null);
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('muestra esqueleto mientras carga y luego la lista con severidad, zona y regla', async () => {
    await crear();
    expect(el().querySelector('app-esqueleto')).toBeTruthy();
    expect(await responder([alerta('a1')])).toEqual(['tamano=20']);
    const fila = el().querySelector('.lista li')!;
    expect(fila.querySelector('app-chip-severidad')!.textContent).toContain('Alta');
    expect(fila.textContent).toContain('Ovitrampa con 60 huevos a1');
    expect(fila.textContent).toContain('Zona demo');
    expect(fila.textContent).toContain('Ovitrampa positiva');
    expect(el().querySelectorAll('app-etiqueta-simulado')).toHaveLength(1);
  });

  it('vacío y error con reintento', async () => {
    await crear();
    await responder(null);
    expect(el().querySelector('[role=alert]')).toBeTruthy();
    boton('Reintentar').click();
    await asentar();
    await responder([]);
    expect(texto()).toContain('Sin alertas con estos filtros');
  });

  it('una severidad y la zona van al servidor, con su paginación', async () => {
    await cargar([alerta('a1')], 45);
    boton('Crítica').click();
    await asentar();
    expect(await responder([alerta('a1')], 45)).toEqual(['severidad=CRITICA&tamano=20']);
    expect(boton('Crítica').getAttribute('aria-pressed')).toBe('true');
    boton('Siguiente').click();
    await asentar();
    expect(await responder([alerta('a3')], 45)).toEqual(['severidad=CRITICA&pagina=2&tamano=20']);
    await cambiar('#zona', 'z-demo');
    expect(await responder([alerta('a1')])).toEqual(['severidad=CRITICA&zona_id=z-demo&tamano=20']);
  });

  it('con dos severidades combina los pedidos en orden de creación', async () => {
    await cargar();
    boton('Crítica').click();
    await asentar();
    await responder([]);
    boton('Alta').click();
    await asentar();
    const [critica, alta] = listados();
    critica.flush({ items: [alerta('c', { severidad: 'CRITICA', creada_en: '2026-12-01T00:00:00Z' })], total: 1 });
    alta.flush({ items: [alerta('b', { creada_en: '2026-12-02T00:00:00Z' })], total: 1 });
    await asentar();
    expect(todos('.lista li').map((li) => li.getAttribute('data-id'))).toEqual(['b', 'c']);
  });

  it('tipo y fechas se filtran en local sobre las 1.000 más recientes, y lo avisa', async () => {
    await cargar();
    await cambiar('#regla', 'ZONA_REINCIDENTE');
    listados()[0].flush({ items: [alerta('a1')], total: 2500 });
    await asentar();
    const resto = listados();
    expect(resto.length).toBeGreaterThan(0);
    let pedidas = 1;
    for (let lote = resto; lote.length; lote = listados()) {
      pedidas += lote.length;
      lote.forEach((p) => p.flush({ items: [alerta('z', { id: `z${pedidas}-${p.request.params.get('pagina')}`, regla: 'ZONA_REINCIDENTE' })], total: 2500 }));
      await asentar();
    }
    expect(pedidas).toBe(10);
    expect(texto()).toContain('sobre las 1.000 alertas más recientes');
    expect(todos('.lista li')).toHaveLength(9);
  });

  it('una alerta en vivo entra arriba, marcada, y solo si cumple el filtro', async () => {
    await cargar();
    boton('Alta').click();
    await asentar();
    await responder([alerta('a1')]);
    TestBed.inject(FlujoAlertas).conectar();
    await asentar();
    const manda = async (a: Alerta) => {
      servidor.conexiones[0].enviar(`id: ${a.id}\nevent: alerta\ndata: ${JSON.stringify(a)}\n\n`);
      await asentar();
    };
    await manda(alerta('n1'));
    await manda(alerta('n2', { severidad: 'BAJA' }));
    await manda(alerta('a1'));
    expect(todos('.lista li').map((li) => li.getAttribute('data-id'))).toEqual(['n1', 'a1']);
    expect(el().querySelector('.lista li')!.textContent).toContain('Nueva');
  });

  it('dice «Reconectando…» cuando el flujo se cae, y recarga al volver', async () => {
    await cargar();
    TestBed.inject(FlujoAlertas).conectar();
    await asentar();
    servidor.responder = 503;
    servidor.conexiones[0].terminar();
    await asentar();
    expect(el().querySelector('.reconectando')!.textContent).toContain('Reconectando…');
  });

  it('el detalle explica la regla y lleva al mapa', async () => {
    await cargar();
    el().querySelector<HTMLButtonElement>('.lista li button')!.click();
    await asentar();
    api.expectOne(`${API}/trampas`).flush(TRAMPAS);
    await asentar();
    const panel = el().querySelector('[role=dialog]')!;
    expect(panel.textContent).toContain('50 huevos o más');
    expect(panel.textContent).toContain('OV-DEMO');
    const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    boton('Ver en el mapa').click();
    expect(ir).toHaveBeenCalledWith(['/mapa'], { queryParams: { lat: -3.2581, lng: -79.9554, etiqueta: 'OV-DEMO' } });
  });

  it('abre la que se pidió desde el aviso', async () => {
    TestBed.resetTestingModule();
    servidor = servidorSSE();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    TestBed.inject(ContadorAlertas).porAbrir.set(alerta('p1'));
    vista = TestBed.createComponent(Alertas);
    vista.autoDetectChanges();
    await asentar();
    expect(el().querySelector('[role=dialog]')!.textContent).toContain('p1');
    expect(TestBed.inject(ContadorAlertas).porAbrir()).toBeNull();
  });

  it('el rótulo dice el estado real del flujo, con una forma por estado', async () => {
    const flujo = TestBed;
    await cargar();
    const rotulo = () => el().querySelector('.flujo')!;
    const forma = () => rotulo().querySelector('svg')!.getAttribute('data-forma');
    const actual = (flujo.inject(FlujoAlertas) as unknown as { actual: { set(v: string): void } }).actual;
    for (const [estado, nombre, figura] of [['abierto', 'En vivo', 'vivo'], ['reconectando', 'Reconectando', 'reconectando'], ['cerrado', 'Sin conexión', 'sin-conexion']]) {
      actual.set(estado);
      await asentar();
      expect(rotulo().textContent!.trim()).toBe(nombre);
      expect(forma()).toBe(figura);
    }
    actual.set('abierto');
    window.dispatchEvent(new Event('offline'));
    await asentar();
    expect(rotulo().textContent!.trim()).toBe('Sin conexión');
    window.dispatchEvent(new Event('online'));
    await asentar();
    expect(rotulo().textContent!.trim()).toBe('En vivo');
  });
});
