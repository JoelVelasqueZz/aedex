import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Canton } from '../../core/canton';
import { OperacionSemanal } from './operacion-semanal';

const zona = (zona_id: string, ipo: number, parroquia: string) => ({
  zona_id, zona_nombre: `Zona ${zona_id}`, parroquia, indice_positividad: ipo,
  ovitrampas_leidas: 4, ovitrampas_positivas: 1, origen: 'SIMULADO',
});
const ZONAS = [
  { id: 'a', nombre: 'Zona a', parroquia: 'Machala' },
  { id: 'b', nombre: 'Zona b', parroquia: 'Pasaje' },
  { id: 'c', nombre: 'Zona c', parroquia: 'Balsas' },
];
const RANKING = {
  semana: '2026-50', calculado_con: 'redis',
  zonas: [zona('a', 75, 'Machala'), zona('b', 25, 'Pasaje')],
  sin_lecturas: [{ zona_id: 'c', zona_nombre: 'Zona c' }],
};
const COBERTURA = {
  semana: '2026-50', calculado_con: 'redis', total: { activas: 12, visitadas: 8, porcentaje: 66.7 },
  zonas: [
    { zona_id: 'a', activas: 5, visitadas: 5, porcentaje: 100 },
    { zona_id: 'b', activas: 4, visitadas: 3, porcentaje: 75 },
    { zona_id: 'c', activas: 3, visitadas: 0, porcentaje: 0 },
  ],
};
const PARTICIPACION = {
  semana: '2026-50', calculado_con: 'redis', aproximado: true, unicos: 7, origen: 'SIMULADO',
  semana_anterior: { semana: '2026-49', unicos: 4 }, ultimas_4_semanas: 11,
};

describe('Operación semanal por cantón', () => {
  let vista: ComponentFixture<OperacionSemanal>;
  let api: HttpTestingController;
  const tarjetas = () => [...(vista.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('app-tarjeta-grafico')];
  const texto = (i: number) => tarjetas()[i].textContent!.replace(/\s+/g, ' ');
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T15:00:00Z'));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(OperacionSemanal);
    vista.autoDetectChanges();
    await asentar();
    for (const p of api.match(() => true)) {
      const url = p.request.urlWithParams;
      p.flush(url.includes('/zonas') ? ZONAS : url.includes('/ranking') ? RANKING : url.includes('/cobertura') ? COBERTURA : PARTICIPACION);
    }
    await asentar();
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  const elegir = async (id: string) => {
    TestBed.inject(Canton).elegir(id);
    await asentar();
  };

  it('toda la provincia muestra todas las zonas', async () => {
    expect(texto(0)).toContain('Zona a');
    expect(texto(0)).toContain('Zona b');
    expect(texto(1)).toContain('8 de 12 ovitrampas');
  });

  it('un cantón filtra ranking y cobertura sin volver a pedirlos; la participación sigue provincial', async () => {
    await elegir('pasaje');
    expect(texto(0)).toContain('Zona b');
    expect(texto(0)).not.toContain('Zona a');
    expect(texto(0)).not.toContain('Zona c');
    expect(texto(1)).toContain('3 de 4 ovitrampas visitadas (75 %)');
    expect(texto(2)).toContain('toda la provincia');
    expect(texto(2)).toContain('7 personas');
    api.verify();
  });

  it('un cantón sin lecturas lo dice en lugar de mostrar ceros', async () => {
    await elegir('balsas');
    expect(texto(0)).toContain('Sin lecturas esta semana');
    expect(texto(1)).toContain('Sin lecturas esta semana');
    expect(texto(1)).not.toContain('0 de 3');
  });
});
