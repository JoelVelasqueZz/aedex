import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Canton } from '../../core/canton';
import { LISTA_PARROQUIAS } from '../../testing/parroquias';
import { Tecnicos } from './tecnicos';

const API = 'http://127.0.0.1:8080/api';
const asignada = (tecnico_id: number, parroquias: string[]) => ({ tecnico_id, parroquias, asignado_por: 1, actualizado_en: '2026-12-26T15:00:00Z' });

describe('Técnicos', () => {
  let vista: ComponentFixture<Tecnicos>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => e.textContent!.replace(/\s+/g, ' ').trim();
  const filas = () => [...el().querySelectorAll('tbody tr')].map((f) => [...f.querySelectorAll('td')].map((c) => texto(c)));
  const boton = (nombre: string) => [...el().querySelectorAll('button')].find((b) => texto(b) === nombre)!;
  const casilla = (nombre: string) => [...el().querySelectorAll('label')].find((l) => texto(l) === nombre)!.querySelector('input')!;
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  const pulsar = async (b: HTMLElement) => {
    b.click();
    await asentar();
  };
  const crear = async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }]), provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Tecnicos);
    vista.autoDetectChanges();
    await asentar();
  };
  const instalaciones = () => api.expectOne(`${API}/objetos/instalaciones`);
  const llegar = async (contar = true) => {
    api.expectOne(`${API}/auth/users/nombres?rol=TECNICO`).flush([{ id: 4, nombre: 'Ana Ríos' }, { id: 7, nombre: 'Luis Paz' }]);
    api.expectOne(`${API}/asignaciones`).flush([asignada(4, ['070154', 'U-0701-PB'])]);
    api.expectOne(`${API}/parroquias`).flush({ fuentes: {}, parroquias: LISTA_PARROQUIAS });
    if (contar) instalaciones().flush([{ objeto_id: 'a', usuario_id: 4 }, { objeto_id: 'b', usuario_id: 4 }]);
    await asentar();
  };
  afterEach(() => api.verify());

  it('dice las parroquias de cada uno y cuántas instaló', async () => {
    await crear();
    await llegar();
    expect(filas()).toEqual([
      ['Ana Ríos', 'El Retiro, Puerto Bolívar', '2'],
      ['Luis Paz', 'Sin asignar: ve todas', '0'],
    ]);
  });

  it('su número lleva a sus ovitrampas en toda la provincia', async () => {
    await crear();
    await llegar();
    TestBed.inject(Canton).elegir('pasaje');
    await pulsar(el().querySelector<HTMLElement>('tbody a')!);
    expect(TestBed.inject(Router).url).toBe('/ovitrampas?tecnico=4');
    expect(TestBed.inject(Canton).actual().nombre).toBe('El Oro (provincia)');
    expect(el().querySelector('[role=dialog]')).toBeNull();
  });

  it('al abrirlo se cambian sus parroquias y se guardan', async () => {
    await crear();
    await llegar();
    await pulsar(boton('Ana Ríos'));
    expect(casilla('El Retiro').checked).toBe(true);
    expect(casilla('Pasaje').checked).toBe(false);
    await pulsar(casilla('Pasaje'));
    await pulsar(casilla('Puerto Bolívar'));
    await pulsar(boton('Guardar parroquias'));
    const p = api.expectOne({ method: 'PUT', url: `${API}/asignaciones/4` });
    expect(p.request.body).toEqual({ parroquias: ['070154', '070950'] });
    p.flush(asignada(4, ['070154', '070950']));
    await asentar();
    expect(el().querySelector('[role=dialog]')).toBeNull();
    expect(filas()[0][1]).toBe('El Retiro, Pasaje');
    expect(texto(el().querySelector('[role=status]')!)).toBe('Guardado: Ana Ríos tiene 2 parroquias.');
  });

  it('si no se guarda, lo dice y conserva lo elegido', async () => {
    await crear();
    await llegar();
    await pulsar(boton('Luis Paz'));
    await pulsar(casilla('Pasaje'));
    await pulsar(boton('Guardar parroquias'));
    api.expectOne({ method: 'PUT', url: `${API}/asignaciones/7` }).flush({}, { status: 503, statusText: 'x' });
    await asentar();
    expect(texto(el().querySelector('[role=alert]')!)).toContain('No se pudieron guardar');
    expect(casilla('Pasaje').checked).toBe(true);
    // Cancelar no deja nada cambiado
    await pulsar(boton('Cancelar'));
    expect(filas()[1][1]).toBe('Sin asignar: ve todas');
  });

  it('sin saber cuántas instalaron, el resto se ve igual', async () => {
    await crear();
    instalaciones().flush({}, { status: 503, statusText: 'x' });
    await llegar(false);
    expect(filas().map((f) => f[2])).toEqual(['—', '—']);
  });

  it('si no se puede cargar, se reintenta', async () => {
    await crear();
    api.expectOne(`${API}/auth/users/nombres?rol=TECNICO`).flush({}, { status: 503, statusText: 'x' });
    api.expectOne(`${API}/asignaciones`).flush([]);
    api.expectOne(`${API}/parroquias`).flush({ fuentes: {}, parroquias: LISTA_PARROQUIAS });
    instalaciones().flush([]);
    await asentar();
    await pulsar(boton('Reintentar'));
    api.expectOne(`${API}/auth/users/nombres?rol=TECNICO`).flush([]);
    api.expectOne(`${API}/asignaciones`).flush([]);
    instalaciones().flush([]);
    await asentar();
    expect(texto()).toContain('Todavía no hay técnicos');
  });
});
