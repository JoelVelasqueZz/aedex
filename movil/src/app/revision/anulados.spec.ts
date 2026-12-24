import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { ActionSheetController } from '@ionic/angular';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ApiRevision } from './api-revision';
import { Bandeja } from './bandeja';
import { DetalleRevisionPage } from './detalle.page';
import { MetricasPage } from './metricas.page';
import { RevisionPage } from './revision.page';
import { ReporteRevision, TRANSICIONES, accionesDe, interpretarResumen } from './revision';

const reporte = (extra: Partial<ReporteRevision> = {}): ReporteRevision => ({
  id: 'r1', tipo_criadero: 'TANQUE', ubicacion: { lat: -3.258, lng: -79.955 }, tiene_foto: false, simulado: false,
  creado_en: '2026-12-20T19:00:00.000Z', estado: 'RECIBIDO', version: 'aaaaaaaaaaaaaaaa', ...extra,
});

describe('anulados en Revisión', () => {
  const api = { cambiar: vi.fn(), resumen: vi.fn(), indicadores: vi.fn(async () => []), bandeja: vi.fn(), foto: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiRevision, useValue: api },
        { provide: Router, useValue: { navigateByUrl: vi.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'r1' }) } } },
        { provide: ActionSheetController, useValue: {} },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba('SUPERVISOR', '55'));
  });

  async function detalle(abierto: ReporteRevision) {
    const bandeja = TestBed.inject(Bandeja);
    bandeja.abierto.set(abierto);
    const f = TestBed.createComponent(DetalleRevisionPage);
    await f.whenStable();
    return { bandeja, f, p: f.componentInstance, raiz: f.nativeElement as HTMLElement };
  }

  it('un anulado no admite cambios, se puede filtrar y su foto ya no está', async () => {
    expect(TRANSICIONES.ANULADO).toEqual([]);
    expect(accionesDe('ANULADO')).toEqual([]);
    expect(TestBed.createComponent(RevisionPage).componentInstance.segmentos.map((s) => [s.valor, s.etiqueta])).toContainEqual(['ANULADO', 'Anulados']);

    const { raiz } = await detalle(reporte({ estado: 'ANULADO' }));
    expect(raiz.textContent).toContain('Anulado');
    expect(raiz.textContent).toContain('La persona anuló este reporte: ya no cuenta y su foto se borró.');
    expect(raiz.querySelector('app-como-llegar')).toBeNull();
  });

  it('uno que sigue contando sí ofrece cómo llegar', async () => {
    const { raiz } = await detalle(reporte());
    expect(raiz.querySelector('app-como-llegar')).not.toBeNull();
  });

  it('cambia el estado mandando la versión que se estaba viendo', async () => {
    api.cambiar.mockResolvedValueOnce(reporte({ estado: 'EN_REVISION' }));
    const { p } = await detalle(reporte());
    await p.aplicar(accionesDe('RECIBIDO')[0]);
    expect(api.cambiar).toHaveBeenCalledWith('r1', { estado_esperado: 'RECIBIDO', estado: 'EN_REVISION', version: 'aaaaaaaaaaaaaaaa' });
  });

  it('si la persona lo cambió (409) muestra el reporte nuevo para revisarlo de nuevo', async () => {
    const cambiado = reporte({ tipo_criadero: 'LLANTA', version: 'bbbbbbbbbbbbbbbb' });
    api.cambiar.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { estado_actual: 'RECIBIDO', reporte: cambiado } }));
    const { bandeja, p, f } = await detalle(reporte());
    await p.aplicar(accionesDe('RECIBIDO')[0]);
    await f.whenStable();
    expect(bandeja.abierto()).toEqual(cambiado);
    expect(p.aviso()!.texto).toBe('La persona cambió este reporte; revísalo de nuevo. No se guardó nada.');
    expect(p.acciones().length).toBeGreaterThan(0);
  });

  it('si la persona lo anuló (409) queda en solo lectura', async () => {
    api.cambiar.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { estado_actual: 'ANULADO' } }));
    const { bandeja, p, f, raiz } = await detalle(reporte({ tiene_foto: true }));
    await p.aplicar(accionesDe('RECIBIDO')[0]);
    await f.whenStable();
    expect(bandeja.abierto()).toMatchObject({ estado: 'ANULADO', tiene_foto: false });
    expect(p.acciones()).toEqual([]);
    expect(raiz.querySelector('img')).toBeNull();
    expect(p.aviso()!.texto).toBe('La persona anuló este reporte. No se guardó nada.');
  });

  it('las métricas cuentan los anulados aparte', async () => {
    expect(interpretarResumen({ anulados: 3 }).anulados).toBe(3);
    expect(interpretarResumen({}).anulados).toBe(0);

    api.resumen.mockResolvedValueOnce(interpretarResumen({ total: 4, anulados: 2 }));
    const f = TestBed.createComponent(MetricasPage);
    await f.componentInstance.cargar();
    await f.whenStable();
    expect((f.nativeElement as HTMLElement).textContent).toContain('Anulados por quien reportó, fuera de estas cifras: 2.');
  });
});
