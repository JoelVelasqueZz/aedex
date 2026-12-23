import { TestBed } from '@angular/core/testing';
import { InspeccionesApi } from '../../core/inspecciones-api';
import { OvitrampasApi } from '../ovitrampas/ovitrampas-api';
import { LecturasApi } from './lecturas';

const LAPSO = { desde: Date.parse('2026-12-01T00:00:00Z'), hasta: Date.parse('2026-12-22T00:00:00Z') };
const inspeccion = (objeto_id: string, huevos: number) => ({ objeto_id, timestamp: '2026-12-10T10:00:00Z', formulario: { huevos } });

const sitio = { zona_id: 'z1', ubicacion: { type: 'Point', coordinates: [-79.95, -3.26] } };
const OBJETOS = [{ id: 'u1', nombre: 'OV-0001', estado: 'ACTIVO', ...sitio }, { id: 'u2', nombre: 'OV-0002', estado: 'RETIRADO', ...sitio }];

describe('LecturasApi', () => {
  const crear = (paginas: object[][], total: number, falla = false) => {
    const listar = vi.fn(async ({ pagina = 1 }: { pagina?: number }) => {
      if (falla) throw new Error('sin conexión');
      return { items: paginas[pagina - 1] ?? [], total };
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: InspeccionesApi, useValue: { listar } },
        { provide: OvitrampasApi, useValue: { listar: async () => OBJETOS, zonas: async () => [{ id: 'z1', nombre: 'Centro', parroquia: 'Machala' }] } },
      ],
    });
    return { listar, api: TestBed.inject(LecturasApi) };
  };

  it('une cada inspección con el nombre de su ovitrampa y descarta las que no reconoce', async () => {
    const { api, listar } = crear([[inspeccion('u1', 0), inspeccion('u2', 7), inspeccion('u-desconocida', 3)]], 3);
    const r = await api.entre(LAPSO);
    expect(r.lista.map((l) => [l.nombre, l.huevos])).toEqual([['OV-0001', 0], ['OV-0002', 7]]);
    expect([...r.conocidas]).toEqual(['OV-0001', 'OV-0002']);
    expect(listar).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'OVITRAMPA', desde: '2026-12-01T00:00:00.000Z', hasta: '2026-12-22T00:00:00.000Z' }));
  });

  it('da las activas con su sitio, su zona y su cantón; las retiradas no', async () => {
    const { api } = crear([[]], 0);
    expect((await api.entre(LAPSO)).activas).toEqual([{ nombre: 'OV-0001', lugar: [-79.95, -3.26], zona: 'Centro', canton: 'Machala' }]);
  });

  it('recorre todas las páginas', async () => {
    const { api, listar } = crear([[inspeccion('u1', 1)], [inspeccion('u1', 2)], [inspeccion('u2', 3)]], 201);
    expect((await api.entre(LAPSO)).lista.map((l) => l.huevos)).toEqual([1, 2, 3]);
    expect(listar).toHaveBeenCalledTimes(3);
  });

  it('si falla no devuelve una lista a medias', async () => {
    await expect(crear([], 0, true).api.entre(LAPSO)).rejects.toThrow('sin conexión');
  });
});
