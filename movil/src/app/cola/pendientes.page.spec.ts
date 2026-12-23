import 'fake-indexeddb/auto';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { DescarteAviso } from '../componentes/franja-sync';
import { Ajustes } from '../core/ajustes';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ColaInspecciones, Pendiente } from './cola';
import { PendientesPage } from './pendientes.page';
import { Sincronizador } from './sincronizador';

const inspeccion = (id: string, estado: Pendiente['estado'], motivo?: string): Pendiente => ({
  id, usuario: '7', nombre: `OV-${id}`, creado: 1_700_000_000_000, estado, motivo, intentos: 1,
  datos: { id, objeto_id: `o${id}`, canal: 'MANUAL', timestamp: '2026-12-20T10:00:00Z', gps: { lat: -3.2, lng: -79.9 }, formulario: { estado: 'SECA', huevos: 0 }, capturada_offline: true },
});

describe('Cola: qué falta enviar, por qué y si hay que hacer algo', () => {
  const fallo = signal<'envio' | 'rechazo' | null>(null);
  const conectado = signal(true);
  const wifi = signal(false);
  const automatico = signal(true);

  async function ver(cola: Pendiente[], enviadas = 0) {
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigate: vi.fn(), navigateByUrl: vi.fn() } },
        { provide: AlertController, useValue: {} },
        { provide: Red, useValue: { conectado, enEsperaDeWifi: wifi } },
        { provide: Ajustes, useValue: { envioAutomatico: automatico } },
        { provide: Sincronizador, useValue: { pendientes: () => 0, rechazadas: () => 0, ultimoEnvio: () => null, enviando: () => false, fallo, propias: async () => cola, esperaRol: () => false } },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '7'));
    for (let i = 0; i < enviadas; i++) await TestBed.inject(ColaInspecciones).registrarEnviada({ id: `e${i}`, usuario: '7', nombre: `OV-9${i}`, enviado: i });
    const f = TestBed.createComponent(PendientesPage);
    await f.componentInstance.ionViewWillEnter();
    await f.whenStable();
    const raiz = f.nativeElement as HTMLElement;
    const titulos = () => [...raiz.querySelectorAll('h2')].map((h) => h.textContent!.trim());
    return { f, raiz, titulos, texto: () => raiz.textContent!.replace(/\s+/g, ' ') };
  }

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    fallo.set(null);
    conectado.set(true);
    wifi.set(false);
    automatico.set(true);
  });

  it('separa lo que pide algo de lo que solo espera; rojo solo en lo primero', async () => {
    const { raiz, titulos } = await ver([inspeccion('01', 'pendiente'), inspeccion('02', 'rechazada', 'La captura está lejos de la trampa')]);
    expect(titulos()).toEqual(['Necesita tu atención', 'Por enviar']);
    const urge = raiz.querySelectorAll('.urge');
    expect(urge).toHaveLength(1);
    expect(urge[0].textContent).toContain('OV-02');
    expect(urge[0].textContent).toContain('La captura está lejos de la ovitrampa');
    expect(urge[0].textContent).not.toContain('OV-01');
    expect([...urge[0].querySelectorAll('button')].map((b) => b.textContent!.trim())).toEqual(['Corregir', 'Reintentar', 'Descartar']);
  });

  it.each(['Fuera de la geocerca: a 56 m de la trampa (máximo 30 m)', 'Se tomó muy lejos de la ovitrampa'])(
    'si fue por la distancia no ofrece «Reintentar» y dice qué hacer: %s', async (motivo) => {
      const { raiz } = await ver([inspeccion('02', 'rechazada', motivo)]);
      const urge = raiz.querySelector('.urge')!;
      expect([...urge.querySelectorAll('button')].map((b) => b.textContent!.trim())).toEqual(['Corregir', 'Descartar']);
      expect(urge.textContent).toContain('junto a ella, toca «Corregir»');
    },
  );

  it('los grupos vacíos no salen y lo enviado queda plegado con su cantidad', async () => {
    const { f, raiz, titulos, texto } = await ver([inspeccion('01', 'pendiente')], 3);
    expect(titulos()).toEqual(['Por enviar']);
    const pliegue = raiz.querySelector<HTMLButtonElement>('.ui-pliegue[aria-expanded]')!;
    expect(pliegue.getAttribute('aria-expanded')).toBe('false');
    expect(texto()).toContain('Las últimas 3');
    expect(texto()).not.toContain('OV-90');
    pliegue.click();
    await f.whenStable();
    expect(texto()).toContain('OV-90');
  });

  it.each([
    ['sin conexión', () => conectado.set(false), 'No hay conexión. Se enviará solo al volver la señal.'],
    ['con el envío automático apagado', () => automatico.set(false), 'El envío automático está apagado'],
    ['esperando Wi-Fi', () => wifi.set(true), 'Esperando Wi-Fi'],
    ['tras un intento fallido', () => fallo.set('envio'), 'Se reintentará solo'],
    ['en lo normal', () => undefined, 'No tienes que hacer nada'],
  ])('%s dice por qué espera, sin rojo', async (_, preparar, frase) => {
    preparar();
    const { raiz, texto } = await ver([inspeccion('01', 'pendiente')]);
    expect(texto()).toContain(frase);
    expect(raiz.querySelector('.urge')).toBeNull();
  });

  it('quitar el aviso flotante no quita el problema de la Cola', async () => {
    const { f, titulos } = await ver([inspeccion('02', 'rechazada', 'Motivo')]);
    TestBed.inject(DescarteAviso).firma.set('true|0|1|rechazo');
    await f.whenStable();
    expect(titulos()).toEqual(['Necesita tu atención']);
  });
});
