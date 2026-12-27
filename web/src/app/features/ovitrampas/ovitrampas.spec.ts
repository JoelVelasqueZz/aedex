import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Canton } from '../../core/canton';
import * as csv from '../../core/csv';
import { Ovitrampas } from './ovitrampas';
import { UsuariosApi } from '../usuarios/usuarios-api';
import { Inspeccion, InspeccionesApi } from '../../core/inspecciones-api';
import { Instalacion, Lote, Movimiento, Ovitrampa, OvitrampasApi } from './ovitrampas-api';

const API = 'http://127.0.0.1:8080/api';
const LOTE = '11111111-2222-4333-8444-555555555555';
const punto = (lng: number, lat: number) => ({ type: 'Point' as const, coordinates: [lng, lat] as [number, number] });
const trampa = (id: string, nombre: string, cambio: Partial<Ovitrampa> = {}): Ovitrampa => ({
  id, nombre, estado: 'ACTIVO', zona_id: 'z-a', ubicacion: punto(-79.9605, -3.2585), instalado_en: null, lote_qr_id: null, ...cambio,
});
const VIEJA = trampa('t1', 'OV-SIM-01');
const INSTALADA = trampa('t2', 'OV-0002', { instalado_en: '2026-12-20T15:00:00Z', lote_qr_id: LOTE, zona_id: 'z-b' });
const NUEVA = trampa('t3', 'OV-0010', { estado: 'SIN_INSTALAR', zona_id: null, ubicacion: null, lote_qr_id: LOTE });
const RETIRADA = trampa('t4', 'OV-0003', { estado: 'RETIRADO', zona_id: null, ubicacion: null, lote_qr_id: LOTE });
const lote = (cambio: Partial<Lote> = {}): Lote => ({ id: LOTE, cantidad: 3, nota: 'Barrio norte', creado_en: '2026-12-19T15:00:00Z', sin_instalar: 1, ...cambio });
const mov = (tipo: Movimiento['tipo'], cambio: Partial<Movimiento> = {}): Movimiento => ({
  id: `m-${tipo}`, tipo, ubicacion_anterior: null, zona_anterior: null, ubicacion: punto(-79.9605, -3.2585), zona_id: 'z-b', precision_m: 8.4,
  usuario_id: 4, capturado_en: '2026-12-20T15:00:00Z', registrado_en: '2026-12-20T15:00:05Z', capturado_offline: false, ...cambio,
});

describe('Ovitrampas', () => {
  let vista: ComponentFixture<Ovitrampas>;
  let api: HttpTestingController;
  let guardar: ReturnType<typeof vi.spyOn>;
  let visitas: ReturnType<typeof vi.spyOn>;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => e.textContent!.replace(/\s+/g, ' ').trim();
  const todos = <T extends Element = HTMLElement>(s: string) => [...el().querySelectorAll<T>(s)];
  const boton = (nombre: string) => todos<HTMLButtonElement>('button').find((b) => texto(b) === nombre)!;
  const panel = () => el().querySelector<HTMLElement>('[role=dialog]');
  const codigos = () => todos('tbody .abrir').map((b) => texto(b));
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  const pulsar = async (b: HTMLElement) => {
    b.click();
    await asentar();
  };
  const poner = async (selector: string, valor: string, evento = 'change') => {
    const campo = el().querySelector<HTMLInputElement>(selector)!;
    campo.value = valor;
    campo.dispatchEvent(new Event(evento, { bubbles: true }));
    await asentar();
  };
  const estado = (nombre: string) => todos<HTMLButtonElement>('.totales button').find((b) => texto(b).startsWith(nombre))!;
  const listas = async (trampas = [VIEJA, NUEVA, INSTALADA, RETIRADA], lotes = [lote()]) => {
    api.expectOne(`${API}/objetos?tipo=OVITRAMPA`).flush(trampas);
    api.expectOne(`${API}/objetos/lotes`).flush(lotes);
    await asentar();
  };
  /** `null`: no se puede saber quién las instaló. */
  const crear = async (instaladas: Instalacion[] | null = [], direccion = '/') => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }]), provideHttpClient(), provideHttpClientTesting()] });
    await TestBed.inject(Router).navigateByUrl(direccion);
    vi.spyOn(TestBed.inject(OvitrampasApi), 'instalaciones').mockImplementation(async () => {
      if (!instaladas) throw new Error();
      return instaladas;
    });
    api = TestBed.inject(HttpTestingController);
    visitas = vi.spyOn(TestBed.inject(InspeccionesApi), 'listar').mockResolvedValue({ items: [], total: 0 });
    vista = TestBed.createComponent(Ovitrampas);
    vista.autoDetectChanges();
    await asentar();
    api.expectOne(`${API}/zonas`).flush([{ id: 'z-a', nombre: 'Centro', parroquia: 'Machala' }, { id: 'z-b', nombre: 'Norte', parroquia: 'Pasaje' }]);
  };
  const cargar = async (trampas?: Ovitrampa[], lotes?: Lote[]) => {
    await crear();
    await listas(trampas, lotes);
  };
  const abrir = async (codigo: string, movimientos: Movimiento[] = []) => {
    // Sin nombres: se ve el texto de respaldo
    vi.spyOn(TestBed.inject(UsuariosApi), 'nombres').mockResolvedValue([]);
    await pulsar(todos('tbody .abrir').find((b) => texto(b) === codigo)!);
    const id = [VIEJA, NUEVA, INSTALADA, RETIRADA].find((t) => t.nombre === codigo)!.id;
    api.expectOne(`${API}/objetos/${id}/movimientos`).flush(movimientos);
    await asentar();
  };

  beforeEach(() => {
    guardar = vi.spyOn(csv.descargas, 'archivo').mockImplementation(() => {});
  });
  afterEach(() => {
    api.verify();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe('listado', () => {
    it('ordena por código y dice estado, zona y cómo se registró', async () => {
      await cargar();
      expect(codigos()).toEqual(['OV-0002', 'OV-0003', 'OV-0010', 'OV-SIM-01']);
      const filas = todos('tbody tr').map((f) => [...f.querySelectorAll('td')].slice(1).map((c) => texto(c)));
      expect(filas).toEqual([
        ['Instalada', 'Norte', '20/12/2026', 'Barrio norte'],
        ['Retirada', '—', '—', 'Barrio norte'],
        ['Sin instalar', '—', '—', 'Barrio norte'],
        ['Instalada', 'Centro', 'Sin fecha', '—'],
      ]);
    });

    it('sin fecha de instalación muestra la de registro, en la lista y en la ficha', async () => {
      await cargar([trampa('t1', 'OV-SIM-01', { creado_en: '2026-12-22T15:00:00Z' })]);
      expect(texto(el().querySelector('tbody .fija')!)).toBe('Registrada el 22/12/2026');
      await abrir('OV-SIM-01');
      expect(texto(panel()!)).toContain('Registrada el 22/12/2026');
    });

    it('un lote sin nota se nombra por su fecha, sin su código interno', async () => {
      await cargar(undefined, [{ ...lote(), nota: null }]);
      const celda = texto(todos('tbody tr')[0].querySelector('td:last-child')!);
      expect(celda).toMatch(/^Del \d\d\/\d\d\/\d{4}$/);
      expect(texto(el().querySelector('tbody')!)).not.toContain(LOTE.slice(0, 8));
    });

    it('cuenta cuántas hay en cada estado', async () => {
      await cargar();
      expect(todos('.totales button').map((d) => [...d.children].map((c) => texto(c)))).toEqual([
        ['Instaladas', '2'], ['Sin instalar', '1'], ['Fuera de servicio', '0'], ['Retiradas', '1'],
      ]);
    });

    it('filtra por estado, por lote y por código', async () => {
      await cargar();
      await pulsar(estado('Sin instalar'));
      expect(codigos()).toEqual(['OV-0010']);
      expect(estado('Sin instalar').getAttribute('aria-pressed')).toBe('true');
      expect(estado('Instaladas').getAttribute('aria-pressed')).toBe('false');
      // Pulsarlo otra vez las muestra todas
      await pulsar(estado('Sin instalar'));
      expect(codigos()).toHaveLength(4);
      const columnas = () => todos('thead th').map((c) => texto(c));
      expect(columnas()).toContain('Lote');
      await poner('#lote', LOTE);
      expect(codigos()).toEqual(['OV-0002', 'OV-0003', 'OV-0010']);
      // Todas son de ese lote: la columna sobra
      expect(columnas()).not.toContain('Lote');
      await poner('#buscar', 'ov-0003', 'input');
      expect(codigos()).toEqual(['OV-0003']);
      await pulsar(boton('Limpiar filtros'));
      expect(codigos()).toHaveLength(4);
    });

    it('sigue el cantón de la barra y explica dónde están las que no tienen lugar', async () => {
      await cargar();
      TestBed.inject(Canton).elegir('pasaje');
      await asentar();
      expect(codigos()).toEqual(['OV-0002']);
      expect(texto()).toContain('Solo Pasaje');
      expect(texto()).toContain('2 sin ubicación no se muestran');
    });

    it('pasa de página y al filtrar vuelve a la primera', async () => {
      await cargar(Array.from({ length: 23 }, (_, i) => trampa(`n${i}`, `OV-${String(i + 1).padStart(4, '0')}`)));
      expect(codigos()).toHaveLength(20);
      await pulsar(boton('Siguiente'));
      expect(codigos()).toEqual(['OV-0021', 'OV-0022', 'OV-0023']);
      await poner('#buscar', 'OV-0001', 'input');
      expect(codigos()).toEqual(['OV-0001']);
    });

    it('si no hay ninguna invita a generar etiquetas; si falla, se reintenta', async () => {
      await crear();
      api.expectOne(`${API}/objetos?tipo=OVITRAMPA`).flush({}, { status: 503, statusText: 'x' });
      api.expectOne(`${API}/objetos/lotes`).flush([]);
      await asentar();
      await pulsar(boton('Reintentar'));
      await listas([], []);
      expect(texto()).toContain('Todavía no hay ovitrampas');
    });
  });

  describe('quién las instaló', () => {
    const instalada = (objeto_id: string, usuario_id: number): Instalacion => ({
      objeto_id, usuario_id, instalado_en: '2026-12-20T15:00:00Z', zona_id: 'z-b', ubicacion: punto(-79.96, -3.25),
    });
    const OTRA = trampa('t5', 'OV-0005', { instalado_en: '2026-12-21T15:00:00Z', zona_id: 'z-a' });
    const montar = async (direccion?: string) => {
      await crear([instalada('t2', 4), instalada('t5', 9)], direccion);
    };
    const opciones = () => todos<HTMLOptionElement>('#tecnico option').map((o) => texto(o));

    it('dice el nombre bajo la fecha y deja ver solo las de un técnico', async () => {
      await montar();
      api.expectOne((r) => r.url.includes('/users/nombres?ids=4,9')).flush([{ id: 4, nombre: 'Rosa Mora' }, { id: 9, nombre: 'Luis Paz' }]);
      await listas([VIEJA, NUEVA, INSTALADA, OTRA]);
      const instaladas = () => todos('tbody .fija').map((c) => texto(c));
      expect(instaladas()).toEqual(['20/12/2026 Rosa Mora', '21/12/2026 Luis Paz', '—', 'Sin fecha']);
      expect(opciones()).toEqual(['Instaladas por cualquiera', 'Luis Paz', 'Rosa Mora']);
      await poner('#tecnico', '4');
      expect(codigos()).toEqual(['OV-0002']);
      await pulsar(boton('Limpiar filtros'));
      expect(codigos()).toHaveLength(4);
    });

    it('llega filtrada desde Técnicos', async () => {
      await montar('/ovitrampas?tecnico=9');
      api.expectOne((r) => r.url.includes('/users/nombres')).flush([{ id: 9, nombre: 'Luis Paz' }]);
      await listas([VIEJA, NUEVA, INSTALADA, OTRA]);
      expect(codigos()).toEqual(['OV-0005']);
      expect(el().querySelector<HTMLSelectElement>('#tecnico')!.value).toBe('9');
      // Sin su nombre se reconoce por el número
      expect(opciones()).toContain('Usuario 4');
    });

    it('si no se puede saber, la lista se ve igual y sin ese filtro', async () => {
      await crear(null);
      await listas();
      expect(codigos()).toHaveLength(4);
      expect(el().querySelector('#tecnico')).toBeNull();
    });
  });

  describe('generar etiquetas', () => {
    const PDF = new Blob(['%PDF-'], { type: 'application/pdf' });
    const enviar = async (cantidad = '3', nota = ' Barrio sur ') => {
      await pulsar(boton('Generar etiquetas QR'));
      await poner('#cantidad', cantidad, 'input');
      await poner('#nota', nota, 'input');
      await pulsar(boton('Crear y descargar PDF'));
    };

    it('crea el lote, descarga su PDF y refresca el listado', async () => {
      await cargar();
      await enviar();
      const alta = api.expectOne({ method: 'POST', url: `${API}/objetos/lotes` });
      expect(alta.request.body).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), cantidad: 3, nota: 'Barrio sur' });
      alta.flush({ ...lote(), trampas: [{ id: 'x', nombre: 'OV-0011' }, { id: 'y', nombre: 'OV-0012' }, { id: 'z', nombre: 'OV-0013' }] });
      await asentar();
      const pdf = api.expectOne(`${API}/objetos/lotes/${LOTE}/qr.pdf`);
      expect(pdf.request.responseType).toBe('blob');
      pdf.flush(PDF);
      await asentar();
      expect(guardar).toHaveBeenCalledWith('aedex-qr-lote-11111111.pdf', PDF);
      await listas();
      expect(texto(panel()!)).toContain('OV-0011 a OV-0013');
      expect(texto(panel()!)).toContain('100 %');
    });

    it.each(['0', '101', '2.5', ''])('no acepta %s etiquetas', async (cantidad) => {
      await cargar();
      await enviar(cantidad);
      expect(texto(panel()!)).toContain('entre 1 y 100');
      api.expectNone({ method: 'POST', url: `${API}/objetos/lotes` });
    });

    it('si falla al crear, el reintento lleva el mismo identificador y no duplica', async () => {
      await cargar();
      await enviar();
      const uno = api.expectOne({ method: 'POST', url: `${API}/objetos/lotes` });
      uno.flush({}, { status: 503, statusText: 'x' });
      await asentar();
      expect(texto(panel()!)).toContain('No se pudo crear el lote');
      await pulsar(boton('Crear y descargar PDF'));
      const dos = api.expectOne({ method: 'POST', url: `${API}/objetos/lotes` });
      expect(dos.request.body.id).toBe(uno.request.body.id);
      dos.flush({}, { status: 503, statusText: 'x' });
      await asentar();
      // Con otra cantidad es otro pedido
      await poner('#cantidad', '5', 'input');
      await pulsar(boton('Crear y descargar PDF'));
      const tres = api.expectOne({ method: 'POST', url: `${API}/objetos/lotes` });
      expect(tres.request.body.id).not.toBe(uno.request.body.id);
      tres.flush({}, { status: 503, statusText: 'x' });
      await asentar();
    });

    it('si falla solo el PDF, el lote ya existe y se descarga otra vez sin crear más', async () => {
      await cargar();
      await enviar();
      api.expectOne({ method: 'POST', url: `${API}/objetos/lotes` }).flush({ ...lote(), trampas: [{ id: 'x', nombre: 'OV-0011' }] });
      await asentar();
      api.expectOne(`${API}/objetos/lotes/${LOTE}/qr.pdf`).flush(new Blob(), { status: 503, statusText: 'x' });
      await asentar();
      await listas();
      expect(texto(panel()!)).toContain('No se pudo descargar el PDF');
      await pulsar(boton('Descargar PDF otra vez'));
      api.expectOne(`${API}/objetos/lotes/${LOTE}/qr.pdf`).flush(PDF);
      await asentar();
      expect(guardar).toHaveBeenCalledTimes(1);
      expect(texto(panel()!)).not.toContain('No se pudo');
    });

    it('con un lote elegido en el filtro se vuelve a descargar su hoja', async () => {
      await cargar();
      expect(boton('Descargar PDF del lote')).toBeUndefined();
      await poner('#lote', LOTE);
      await pulsar(boton('Descargar PDF del lote'));
      api.expectOne(`${API}/objetos/lotes/${LOTE}/qr.pdf`).flush(PDF);
      await asentar();
      expect(guardar).toHaveBeenCalledTimes(1);
    });
  });

  describe('ficha', () => {
    it('muestra dónde está, quién la instaló y sus cambios de sitio', async () => {
      await cargar();
      await abrir('OV-0002', [
        mov('REUBICACION', { zona_anterior: 'z-a', ubicacion_anterior: punto(-79.95, -3.25), usuario_id: 5, capturado_en: '2026-12-21T15:00:00Z' }),
        mov('INSTALACION', { capturado_offline: true }),
      ]);
      const t = texto(panel()!);
      expect(t).toContain('OV-0002');
      expect(t).toContain('Instalada · reubicada el 21/12/2026');
      expect(t).toContain('-3.25850, -79.96050');
      expect(t).toContain('De Centro a Norte');
      expect(t).toContain('Usuario 5');
      expect(t).toMatch(/Instalación.*Usuario 4.*precisión de 8,4 m.*sin conexión/);
      expect(t).toContain('Barrio norte');
    });

    it('enseña sus fotos más recientes, con fecha, y ninguna si no hay', async () => {
      vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:mini', revokeObjectURL: () => {} }));
      await cargar();
      const visita = (id: string, fotos: string[]) => ({ id, fotos, timestamp: '2026-12-21T15:00:00Z' }) as Inspeccion;
      visitas.mockResolvedValue({ items: [visita('i1', ['f1', 'f2']), visita('i2', ['f3', 'f4', 'f5', 'f6', 'f7'])], total: 2 });
      await abrir('OV-0002');
      expect(visitas).toHaveBeenLastCalledWith({ objeto_id: 't2', con_foto: true, tamano: 6 });
      for (const p of api.match((r) => r.url.includes('/fotos/'))) {
        expect(p.request.urlWithParams).toMatch(/mini=true$/);
        p.flush(new Blob(['x']));
      }
      await asentar();
      expect(panel()!.querySelectorAll('app-fotos img')).toHaveLength(6);
      expect(texto(panel()!)).toContain('21/12/2026');
      visitas.mockResolvedValue({ items: [], total: 0 });
      await abrir('OV-SIM-01');
      expect(texto(panel()!)).toContain('Sin fotos');
      vi.unstubAllGlobals();
    });

    it('si no se pueden pedir sus fotos, lo dice y se reintenta', async () => {
      await cargar();
      visitas.mockRejectedValueOnce(new Error('x'));
      await abrir('OV-0002');
      expect(texto(panel()!)).toContain('No se pudieron cargar las fotos');
      await pulsar(boton('Reintentar'));
      expect(texto(panel()!)).toContain('Sin fotos');
    });

    it('una reubicación dentro de la misma zona no dice «de X a X»', async () => {
      await cargar();
      await abrir('OV-0002', [mov('REUBICACION', { zona_anterior: 'z-b', zona_id: 'z-b' })]);
      expect(texto(panel()!)).toContain('Dentro de Norte');
      expect(texto(panel()!)).not.toContain('De Norte a Norte');
    });

    it('una registrada con coordenadas lo dice, sin historial', async () => {
      await cargar();
      await abrir('OV-SIM-01');
      expect(texto(panel()!)).toContain('Registrada con coordenadas');
      expect(texto(panel()!)).toContain('Sin movimientos');
    });

    it('reimprime su QR y la muestra en el mapa', async () => {
      await cargar();
      await abrir('OV-0002');
      await pulsar(boton('Reimprimir QR'));
      const pdf = new Blob(['%PDF-']);
      api.expectOne(`${API}/objetos/t2/qr.pdf`).flush(pdf);
      await asentar();
      expect(guardar).toHaveBeenCalledWith('aedex-qr-OV-0002.pdf', pdf);
      const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await pulsar(boton('Ver en el mapa'));
      expect(ir).toHaveBeenCalledWith(['/mapa'], { queryParams: { lat: -3.2585, lng: -79.9605, etiqueta: 'OV-0002' } });
    });

    it('sin instalar explica cómo se instala y no ofrece el mapa', async () => {
      await cargar();
      await abrir('OV-0010');
      expect(texto(panel()!)).toContain('escanee su QR en el sitio');
      expect(boton('Ver en el mapa')).toBeUndefined();
    });

    it('retirar pide confirmación, avisa de que es definitivo y refresca', async () => {
      await cargar();
      await abrir('OV-0002');
      await pulsar(boton('Retirar ovitrampa'));
      expect(texto(panel()!)).toContain('No se puede deshacer');
      await pulsar(boton('Cancelar'));
      api.expectNone({ method: 'PATCH', url: `${API}/objetos/t2` });
      await pulsar(boton('Retirar ovitrampa'));
      await pulsar(boton('Sí, retirar'));
      const p = api.expectOne({ method: 'PATCH', url: `${API}/objetos/t2` });
      expect(p.request.body).toEqual({ estado: 'RETIRADO' });
      p.flush({ ...INSTALADA, estado: 'RETIRADO' });
      await asentar();
      await listas([{ ...INSTALADA, estado: 'RETIRADO' }]);
      api.expectOne(`${API}/objetos/t2/movimientos`).flush([mov('RETIRO', { ubicacion: null, zona_id: null, precision_m: null })]);
      await asentar();
      expect(texto(panel()!)).toContain('Retirada');
      expect(boton('Retirar ovitrampa')).toBeUndefined();
      expect(boton('Reimprimir QR')).toBeUndefined();
    });

    it('si no se puede retirar, muestra el motivo del servidor', async () => {
      await cargar();
      await abrir('OV-0002');
      await pulsar(boton('Retirar ovitrampa'));
      await pulsar(boton('Sí, retirar'));
      api.expectOne({ method: 'PATCH', url: `${API}/objetos/t2` }).flush({ message: 'Un objeto retirado no se puede modificar' }, { status: 409, statusText: 'x' });
      await asentar();
      expect(texto(panel()!)).toContain('Un objeto retirado no se puede modificar');
    });

    describe('nombres del historial', () => {
      const NOMBRES = `${API}/auth/users/nombres?ids=5,4`;
      const conMovimientos = async () => {
        await cargar();
        await pulsar(todos('tbody .abrir')[0]);
        api.expectOne(`${API}/objetos/t2/movimientos`).flush([mov('REUBICACION', { usuario_id: 5 }), mov('INSTALACION'), mov('RETIRO')]);
        await asentar();
      };

      it('pide una vez los ids distintos y muestra el nombre', async () => {
        await conMovimientos();
        expect(texto(panel()!)).toContain('Usuario 4');
        api.expectOne(NOMBRES).flush([{ id: 4, nombre: 'Ana Ríos' }]);
        await asentar();
        const t = texto(panel()!);
        expect(t).toMatch(/Instalada el 20\/12\/2026[^A-Z]* por Ana Ríos/);
        expect(t).toMatch(/Instalación.*Ana Ríos/);
        expect(t).not.toContain('Usuario 4');
        expect(t).toContain('Usuario 5');
      });

      it('si no se pueden pedir, el historial se ve igual', async () => {
        await conMovimientos();
        api.expectOne(NOMBRES).flush({}, { status: 404, statusText: 'x' });
        await asentar();
        expect(texto(panel()!)).toMatch(/Reubicación.*Usuario 5.*Instalación.*Usuario 4/);
        expect(texto(panel()!)).not.toContain('No se pudo');
      });
    });

    it('una respuesta tardía del historial de otra ficha no se mezcla', async () => {
      await cargar();
      await pulsar(todos('tbody .abrir')[0]);
      const tardia = api.expectOne(`${API}/objetos/t2/movimientos`);
      await abrir('OV-SIM-01');
      tardia.flush([mov('INSTALACION')]);
      await asentar();
      expect(texto(panel()!)).toContain('Sin movimientos');
    });
  });
});
