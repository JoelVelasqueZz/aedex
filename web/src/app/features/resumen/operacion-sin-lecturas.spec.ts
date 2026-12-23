import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OperacionSemanal } from './operacion-semanal';

const ZONAS = [
  { id: 'a', nombre: 'Zona a', parroquia: 'Machala' },
  { id: 'b', nombre: 'Zona b', parroquia: 'Machala' },
  { id: 'canton-machala', nombre: 'Cantón Machala', parroquia: 'Machala' },
];
const RANKING = {
  semana: '2026-50', calculado_con: 'redis', zonas: [],
  sin_lecturas: [{ zona_id: 'b', zona_nombre: 'Zona b' }, { zona_id: 'canton-machala', zona_nombre: 'Cantón Machala' }],
};
const cobertura = (semana: string) => ({
  semana, calculado_con: 'redis', total: { activas: 9, visitadas: 5, porcentaje: 55.6 },
  zonas: [{ zona_id: 'a', activas: 5, visitadas: 5, porcentaje: 100 }, { zona_id: 'b', activas: 4, visitadas: 0, porcentaje: 0 }],
});

describe('«Sin lecturas» solo nombra zonas con ovitrampas', () => {
  let vista: ComponentFixture<OperacionSemanal>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const frase = () => el().textContent!.match(/Sin lecturas \(no cuentan como 0 %\): ([^.]*?)(?=\s{2,}|Fuente|$)/)?.[1].trim();
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  const contestar = (parte: string, cuerpo: object | null) => {
    const p = api.expectOne((r) => r.urlWithParams.includes(parte));
    if (cuerpo) p.flush(cuerpo);
    else p.flush({}, { status: 503, statusText: 'x' });
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T15:00:00Z'));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(OperacionSemanal);
    vista.autoDetectChanges();
    await asentar();
    contestar('/zonas', ZONAS);
    // Con una zona leída, la tarjeta muestra el ranking y la frase
    contestar('/ranking', { ...RANKING, zonas: [{ zona_id: 'a', zona_nombre: 'Zona a (simulado)', indice_positividad: 50, ovitrampas_leidas: 4, ovitrampas_positivas: 2, origen: 'SIMULADO' }] });
    await asentar();
  });
  afterEach(() => vi.useRealTimers());

  it('espera a saber cuáles tienen, y entonces calla las que no', async () => {
    expect(frase()).toBeUndefined();
    contestar('/cobertura', cobertura('2026-50'));
    await asentar();
    expect(frase()).toContain('Zona b');
    expect(el().textContent).not.toContain('Cantón Machala');
  });

  it('las filas no repiten «(simulado)»: la pantalla ya lo dice una vez', () => {
    expect(el().textContent).toContain('Zona a');
    expect(el().textContent).not.toContain('(simulado)');
  });

  it('si la cobertura falla las nombra todas: no inventa', async () => {
    contestar('/cobertura', null);
    await asentar();
    expect(frase()).toContain('Zona b, Cantón Machala');
  });

  it('al cambiar la semana de la cobertura no parpadea', async () => {
    contestar('/cobertura', cobertura('2026-50'));
    await asentar();
    const selector = el().querySelectorAll('select')[1];
    selector.value = '2026-49';
    selector.dispatchEvent(new Event('change'));
    await asentar();
    expect(frase()).toContain('Zona b');
    expect(el().textContent).not.toContain('Cantón Machala');
  });
});
