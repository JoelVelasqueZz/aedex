import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { Sincronizador } from '../cola/sincronizador';
import { comoPermitir } from '../componentes/permiso-denegado';
import { entregarTexto } from '../core/archivo';
import { Permisos } from '../core/permisos';
import { Sesion } from '../core/sesion';
import { AvisoSinLectura } from '../ruta/aviso-sin-lectura';
import { tokenDePrueba } from '../testing/testing';
import { AjustesPage } from './ajustes.page';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const nada = () => 0;

/** El texto de Más, con Avanzado abierto, para un técnico en el teléfono o en el navegador. */
function texto(nativo: boolean): string {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Router, useValue: { navigateByUrl: async () => true } },
      { provide: AlertController, useValue: {} },
      { provide: Sincronizador, useValue: { pendientes: nada, rechazadas: nada, ultimoEnvio: nada, enviando: nada, propias: async () => [] } },
      { provide: AvisoSinLectura, useValue: { disponible: nativo } },
    ],
  });
  Object.assign(TestBed.inject(Permisos), { nativo });
  TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '9'));
  const f = TestBed.createComponent(AjustesPage);
  f.componentInstance.avanzado.set(true);
  f.detectChanges();
  return (f.nativeElement as HTMLElement).innerHTML;
}

describe('Más en el navegador', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'userAgent');
    Reflect.deleteProperty(navigator, 'canShare');
    Reflect.deleteProperty(navigator, 'share');
  });

  it('en Android siguen «Solo Wi-Fi», el aviso de ovitrampas y la vibración', () => {
    const t = texto(true);
    for (const control of ['Solo Wi-Fi', 'Avisarme de ovitrampas sin lectura', 'Vibración']) expect(t).toContain(control);
  });

  it('en el navegador no quedan controles que no hacen nada', () => {
    const t = texto(false);
    expect(t).not.toContain('Solo Wi-Fi');
    expect(t).not.toContain('Avisarme de ovitrampas sin lectura');
    // Chrome de Android sí vibra
    expect(t).toContain('titulo="Vibración"');
  });

  it('en iPhone tampoco la vibración, y los permisos se explican con sus ajustes', () => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: IPHONE });
    const t = texto(false);
    expect(t).not.toContain('titulo="Vibración"');
    expect(t).toContain('Ubicación precisa');
    expect(t).not.toContain('candado');
    expect(comoPermitir(false)).toContain('candado');
  });

  it('en iPhone «descargar» abre la hoja de compartir', async () => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: IPHONE });
    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    expect(await entregarTexto('mis-datos.json', '{}')).toBe('compartido');
    expect(share).toHaveBeenCalled();
  });

  it('en iPhone, cerrar la hoja de compartir sin guardar no se cuenta como guardado', async () => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: IPHONE });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => Promise.reject(new DOMException('', 'AbortError')) });
    await expect(entregarTexto('codigos.txt', 'x', 'text/plain')).rejects.toThrow(/cancel/i);
  });
});
