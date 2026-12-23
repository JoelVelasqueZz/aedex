import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { ActionSheetController } from '@ionic/angular';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { TEXTO_MOTIVO } from '../ciudadano/reporte';
import { ApiRevision } from './api-revision';
import { Bandeja } from './bandeja';
import { DetalleRevisionPage } from './detalle.page';
import {
  ESTADOS, ETIQUETA_MOTIVO, MOTIVOS_DE, ReporteRevision, TRANSICIONES, accionesDe, atrasado, consulta, interpretarResumen,
  ipoProvincial, textoEspera, textoUbicacion, topCantones,
} from './revision';

const reporte = (extra: Partial<ReporteRevision> = {}): ReporteRevision => ({
  id: '3f2b8c1e-5a47-4d9e-9b61-0c7e2d4a8f15',
  tipo_criadero: 'TANQUE',
  ubicacion: { lat: -3.258, lng: -79.955 },
  tiene_foto: false,
  simulado: false,
  creado_en: '2026-12-20T19:00:00.000Z',
  estado: 'RECIBIDO',
  ...extra,
});

describe('cambios de estado posibles', () => {
  it('un reporte nuevo se puede tomar, atender, pedir corregir o descartar', () => {
    expect(accionesDe('RECIBIDO').map((a) => a.estado)).toEqual(['EN_REVISION', 'ATENDIDO', 'POR_CORREGIR', 'DESCARTADO']);
  });

  it('en revisión se puede además devolver a recibidos', () => {
    expect(accionesDe('EN_REVISION').map((a) => a.estado)).toEqual(['ATENDIDO', 'POR_CORREGIR', 'DESCARTADO', 'RECIBIDO']);
  });

  it('lo que espera una corrección solo se cierra, y lo cerrado no cambia', () => {
    expect(accionesDe('POR_CORREGIR').map((a) => a.estado)).toEqual(['ATENDIDO', 'DESCARTADO']);
    expect(accionesDe('ATENDIDO')).toEqual([]);
    expect(accionesDe('DESCARTADO')).toEqual([]);
  });

  it('cada acción ofrece solo los motivos de la lista cerrada de su estado, y todos tienen texto', () => {
    expect(accionesDe('RECIBIDO').find((a) => a.estado === 'ATENDIDO')!.motivos).toEqual(['VISITADO', 'RESUELTO_POR_EL_HOGAR']);
    expect(accionesDe('RECIBIDO').find((a) => a.estado === 'EN_REVISION')!.motivos).toEqual([]);
    for (const e of ESTADOS) for (const a of accionesDe(e)) for (const m of a.motivos) expect(MOTIVOS_DE[a.estado]).toContain(m);
    const todos = Object.values(MOTIVOS_DE).flat();
    expect(new Set(todos).size).toBe(8);
    for (const m of todos) {
      expect(ETIQUETA_MOTIVO[m!]).toBeTruthy();
      expect(TEXTO_MOTIVO[m!]).toBeTruthy();
    }
  });

  it('las transiciones coinciden con las del servidor (los finales no salen)', () => {
    expect(TRANSICIONES.ATENDIDO).toEqual([]);
    expect(TRANSICIONES.DESCARTADO).toEqual([]);
    expect(TRANSICIONES.POR_CORREGIR).not.toContain('EN_REVISION');
  });
});

describe('textos y consulta de la bandeja', () => {
  const ahora = new Date('2026-12-21T01:00:00Z');

  it('manda solo los filtros con valor, más el límite', () => {
    expect(consulta({ estado: 'RECIBIDO', canton: '', tipo: 'LLANTA' })).toBe('estado=RECIBIDO&tipo=LLANTA&limite=30');
    expect(consulta({}, 10)).toBe('limite=10');
    expect(consulta({ antes: '2026-12-20T13:47:10.810Z' })).toContain('antes=2026-12-20T13%3A47%3A10.810Z');
  });

  it('dice cuánto lleva esperando', () => {
    expect(textoEspera('2026-12-21T00:30:00Z', ahora)).toBe('hace menos de 1 h');
    expect(textoEspera('2026-12-20T22:00:00Z', ahora)).toBe('hace 3 h');
    expect(textoEspera('2026-12-19T12:00:00Z', ahora)).toBe('hace 1 día');
    expect(textoEspera('2026-12-10T12:00:00Z', ahora)).toBe('hace 10 días');
    expect(textoEspera('no es fecha', ahora)).toBe('');
  });

  it('solo un reporte nuevo con más de 48 horas está atrasado', () => {
    expect(atrasado({ estado: 'RECIBIDO', creado_en: '2026-12-18T00:00:00Z' }, ahora)).toBe(true);
    expect(atrasado({ estado: 'RECIBIDO', creado_en: '2026-12-20T00:00:00Z' }, ahora)).toBe(false);
    expect(atrasado({ estado: 'EN_REVISION', creado_en: '2026-12-01T00:00:00Z' }, ahora)).toBe(false);
  });

  it('la ubicación se muestra en texto y ya aproximada', () => {
    expect(textoUbicacion({ lat: -3.258, lng: -79.955 })).toBe('-3.258, -79.955');
  });
});

describe('métricas', () => {
  it('el resumen de la bandeja se lee con desconfianza: lo que falta cuenta 0', () => {
    const r = interpretarResumen({ total: 98, por_estado: { RECIBIDO: 98 }, por_dia: [{ dia: '2026-12-20', n: 12 }, { dia: 'x', n: 5 }], ultimos_7_dias: 'mal' });
    expect(r.total).toBe(98);
    expect(r.porEstado).toEqual({ RECIBIDO: 98, EN_REVISION: 0, POR_CORREGIR: 0, ATENDIDO: 0, DESCARTADO: 0 });
    expect(r.porDia).toEqual([{ dia: '2026-12-20', n: 12 }]);
    expect(r.ultimos7Dias).toBe(0);
    expect(interpretarResumen(null).total).toBe(0);
  });

  it('los cantones con más reportes, sin los de 0 ni «sin dato»', () => {
    expect(topCantones({ Machala: 4, Pasaje: 9, Zaruma: 0, SIN_DATO: 80, Piñas: 4 }, 2)).toEqual([{ canton: 'Pasaje', n: 9 }, { canton: 'Machala', n: 4 }]);
  });

  it('el índice de la provincia suma las zonas: positivas entre leídas, no el promedio de los índices', () => {
    const r = ipoProvincial([
      { semana: '2026-50', ovitrampas_leidas: 10, ovitrampas_positivas: 5, origen: 'SIMULADO' },
      { semana: '2026-50', ovitrampas_leidas: 30, ovitrampas_positivas: 3, origen: 'SIMULADO' },
      { semana: '2026-49', ovitrampas_leidas: 8, ovitrampas_positivas: 2, origen: 'SIMULADO' },
      { semana: '2026-51', ovitrampas_leidas: null, ovitrampas_positivas: null, origen: null },
    ]);
    expect(r.puntos.map((p) => [p.semana, p.ipo])).toEqual([['2026-49', 25], ['2026-50', 20], ['2026-51', null]]);
    expect(r.simulado).toBe(true);
    expect(ipoProvincial([{ semana: '2026-50', ovitrampas_leidas: 4, ovitrampas_positivas: 1, origen: 'CAMPO' }]).simulado).toBe(false);
  });
});

describe('bandeja y detalle', () => {
  const api = {
    bandeja: vi.fn(),
    cambiar: vi.fn(),
    foto: vi.fn(),
  };
  let botones: { text: string; handler?: () => void }[] = [];

  function montar(id = reporte().id) {
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiRevision, useValue: api },
        { provide: Router, useValue: { navigateByUrl: vi.fn(), navigate: vi.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id }) } } },
        { provide: ActionSheetController, useValue: { create: async (o: { buttons: typeof botones }) => ((botones = o.buttons), { present: async () => undefined }) } },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba('SUPERVISOR', '3'));
  }

  beforeEach(() => {
    localStorage.clear();
    api.bandeja.mockReset();
    api.cambiar.mockReset();
    api.foto.mockReset();
    botones = [];
  });

  it('carga la bandeja, sigue con el cursor y no repite reportes', async () => {
    montar();
    const b = TestBed.inject(Bandeja);
    api.bandeja.mockResolvedValueOnce({ items: [reporte({ id: 'a' }), reporte({ id: 'b' })], siguiente: '2026-12-20T00:00:00.000Z' });
    await b.cargar({ estado: 'RECIBIDO' });
    expect(b.items()).toHaveLength(2);
    expect(b.cargando()).toBe(false);
    api.bandeja.mockResolvedValueOnce({ items: [reporte({ id: 'b' }), reporte({ id: 'c' })], siguiente: null });
    await b.cargarMas();
    expect(b.items().map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(api.bandeja).toHaveBeenLastCalledWith({ estado: 'RECIBIDO', antes: '2026-12-20T00:00:00.000Z' });
    expect(b.siguiente()).toBeNull();
  });

  it('si falla la carga dice qué pasó, sin códigos, y no deja la lista a medias', async () => {
    montar();
    const b = TestBed.inject(Bandeja);
    api.bandeja.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));
    await b.cargar();
    expect(b.error()).toBe('El servidor tuvo un problema. Vuelve a intentar en un momento.');
    expect(b.cargando()).toBe(false);
  });

  it('un reporte que cambia de estado sale de la lista si ya no cumple el filtro', async () => {
    montar();
    const b = TestBed.inject(Bandeja);
    api.bandeja.mockResolvedValueOnce({ items: [reporte({ id: 'a' }), reporte({ id: 'b' })], siguiente: null });
    await b.cargar({ estado: 'RECIBIDO' });
    b.actualizar(reporte({ id: 'a', estado: 'EN_REVISION' }));
    expect(b.items().map((r) => r.id)).toEqual(['b']);
  });

  it('tomar un reporte para revisión manda el estado que se estaba viendo', async () => {
    montar();
    const b = TestBed.inject(Bandeja);
    b.abierto.set(reporte());
    api.cambiar.mockResolvedValueOnce(reporte({ estado: 'EN_REVISION' }));
    const f = TestBed.createComponent(DetalleRevisionPage);
    await f.componentInstance.aplicar(accionesDe('RECIBIDO')[0]);
    expect(api.cambiar).toHaveBeenCalledWith(reporte().id, { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION' });
    expect(b.abierto()!.estado).toBe('EN_REVISION');
    expect(f.componentInstance.aviso()!.tono).toBe('ok');
  });

  it('descartar pide un motivo de la lista y lo manda tal cual', async () => {
    montar();
    TestBed.inject(Bandeja).abierto.set(reporte());
    api.cambiar.mockResolvedValueOnce(reporte({ estado: 'DESCARTADO', motivo: 'DUPLICADO' }));
    const f = TestBed.createComponent(DetalleRevisionPage);
    await f.componentInstance.aplicar(accionesDe('RECIBIDO').find((a) => a.estado === 'DESCARTADO')!);
    expect(botones.map((x) => x.text)).toEqual(['Foto no clara', 'No es un criadero', 'Duplicado', 'Fuera de El Oro', 'Cancelar']);
    expect(api.cambiar).not.toHaveBeenCalled(); // hasta elegir no se manda nada
    botones.find((x) => x.text === 'Duplicado')!.handler!();
    await vi.waitFor(() => expect(api.cambiar).toHaveBeenCalledWith(reporte().id, { estado_esperado: 'RECIBIDO', estado: 'DESCARTADO', motivo: 'DUPLICADO' }));
  });

  it('si otra persona ya lo cambió (409) muestra lo que dejó y no pisa nada', async () => {
    montar();
    const b = TestBed.inject(Bandeja);
    b.abierto.set(reporte());
    api.cambiar.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { estado_actual: 'ATENDIDO' } }));
    const f = TestBed.createComponent(DetalleRevisionPage);
    await f.componentInstance.aplicar(accionesDe('RECIBIDO')[0]);
    await f.whenStable();
    expect(b.abierto()!.estado).toBe('ATENDIDO');
    expect(f.componentInstance.aviso()!.texto).toContain('Otra persona ya cambió este reporte');
    expect(f.componentInstance.aviso()!.texto).toContain('Atendido');
    // y como ya está cerrado, no quedan acciones
    expect(f.componentInstance.acciones()).toEqual([]);
    expect(api.cambiar).toHaveBeenCalledTimes(1);
  });

  it('un reporte que no es el abierto (se recargó la app) no se muestra ni se puede cambiar', () => {
    montar('otro-id');
    TestBed.inject(Bandeja).abierto.set(reporte());
    const f = TestBed.createComponent(DetalleRevisionPage);
    expect(f.componentInstance.r()).toBeNull();
  });
});
