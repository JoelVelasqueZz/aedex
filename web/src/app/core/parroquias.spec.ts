import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Canton } from './canton';
import { Parroquias } from './parroquias';

const API = 'http://127.0.0.1:8080/api';
const oficial = (codigo: string, nombre: string, canton: string, urbanas: object[] = []) => ({ codigo, nombre, etiqueta: nombre, canton, cabecera: !!urbanas.length, area_km2: 1, urbanas });
const LISTA = {
  fuentes: { oficiales: { fuente: 'CONALI', licencia: 'CC BY 4.0', edicion: '2026' }, urbanas: { fuente: 'Prefectura de El Oro', licencia: 'no declarada' } },
  parroquias: [
    oficial('070150', 'Machala', 'Machala', [{ codigo: 'u1', nombre: 'Puerto Bolívar', etiqueta: 'Puerto Bolívar' }]),
    oficial('070152', 'El Retiro', 'Machala'),
    oficial('070950', 'Pasaje', 'Pasaje'),
  ],
};
const trampa = (objeto_id: string, parroquia_id: string, urbana_id?: string) => ({ objeto_id, tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z', ubicacion: { coordinates: [0, 0] }, parroquia_id, urbana_id });

describe('Parroquias', () => {
  let api: HttpTestingController;
  let p: Parroquias;
  const asentar = () => new Promise((r) => setTimeout(r));
  const crear = async (lista: object = LISTA) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    p = TestBed.inject(Parroquias);
    TestBed.inject(Canton).elegir('machala');
    void p.cargar();
    api.expectOne(`${API}/parroquias`).flush(lista);
    await asentar();
  };
  const ids = () => p.activas()?.map((t) => t.objeto_id);
  const registro = (activas: object[], retiradas: object[] = []) => {
    api.expectOne(`${API}/trampas`).flush(activas);
    api.expectOne(`${API}/trampas?estado=INACTIVO`).flush([]);
    api.expectOne(`${API}/trampas?estado=RETIRADO`).flush(retiradas);
  };

  it('la cabecera incluye las ovitrampas de sus urbanas, y cada urbana solo las suyas', async () => {
    await crear();
    p.elegir('070150');
    registro([trampa('a', '070150', 'u1'), trampa('b', '070150'), trampa('c', '070152')], [{ ...trampa('r', '070150', 'u1'), estado: 'RETIRADO' }]);
    await asentar();
    expect(ids()).toEqual(['a', 'b']);
    p.elegir('u1');
    expect(ids()).toEqual(['a']);
    expect(p.trampas()!.map((t) => t.objeto_id)).toEqual(['a', 'r']);
    registro([]);
    expect(p.elegida()).toMatchObject({ nombre: 'Puerto Bolívar', urbana: true, canton: 'Machala' });
    api.verify();
  });

  it('al cambiar de cantón deja de haber parroquia elegida', async () => {
    await crear();
    p.elegir('070152');
    expect(p.elegida()?.nombre).toBe('El Retiro');
    TestBed.inject(Canton).elegir('pasaje');
    expect(p.elegida()).toBeNull();
    expect(p.delCanton().map((x) => x.nombre)).toEqual(['Pasaje']);
    TestBed.inject(Canton).elegir('el-oro');
    expect(p.delCanton()).toEqual([]);
    // Tampoco reaparece al volver al mismo cantón
    TestBed.inject(Canton).elegir('machala');
    expect(p.elegida()).toBeNull();
  });

  it('sin la capa de urbanas siguen las oficiales', async () => {
    await crear({ fuentes: { ...LISTA.fuentes, urbanas: null }, parroquias: LISTA.parroquias.map((x) => ({ ...x, urbanas: [] })) });
    expect(p.fuentes()?.urbanas).toBeNull();
    expect(p.delCanton().map((x) => x.nombre)).toEqual(['Machala', 'El Retiro']);
  });

  it('si falla lo dice y se puede volver a pedir', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    p = TestBed.inject(Parroquias);
    void p.cargar();
    api.expectOne(`${API}/parroquias`).flush({}, { status: 503, statusText: 'x' });
    await asentar();
    expect(p.estado()).toBe('error');
    void p.cargar();
    api.expectOne(`${API}/parroquias`).flush(LISTA);
    await asentar();
    expect(p.estado()).toBe('ok');
  });
});
