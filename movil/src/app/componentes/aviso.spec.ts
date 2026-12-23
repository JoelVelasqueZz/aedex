import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Aviso, DURACION_OK } from './aviso';
import { TipoAviso, TurnoAvisos, esFormulario } from './turno-avisos';

@Component({
  imports: [Aviso],
  template: `
    @if (uno(); as a) { <app-aviso id="uno" [tipo]="a.tipo" [texto]="a.texto" [accion]="accion()" [clave]="clave()" (actuar)="actuados.push(a.texto)" (cerrar)="cerrados.push(a.texto)" /> }
    @if (dos(); as a) { <app-aviso id="dos" [tipo]="a.tipo" [texto]="a.texto" global /> }
  `,
})
class Pantalla {
  readonly uno = signal<{ tipo: TipoAviso; texto: string } | null>(null);
  readonly dos = signal<{ tipo: TipoAviso; texto: string } | null>(null);
  readonly accion = signal('');
  readonly clave = signal('');
  readonly actuados: string[] = [];
  readonly cerrados: string[] = [];
}

describe('aviso flotante', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Los eventos son de mentira: el navegador no conoce ese puntero y no puede capturarlo
    vi.spyOn(Element.prototype, 'setPointerCapture').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function montar() {
    const f = TestBed.createComponent(Pantalla);
    const raiz = f.nativeElement as HTMLElement;
    const pintar = () => {
      for (let i = 0; i < 3; i++) f.detectChanges();
    };
    const pasar = (ms: number) => {
      vi.advanceTimersByTime(ms);
      pintar();
    };
    const textos = () => [...raiz.querySelectorAll('.vt-aviso .texto')].map((e) => e.textContent!.trim());
    const caja = () => raiz.querySelector<HTMLElement>('.vt-aviso')!;
    pintar();
    return { p: f.componentInstance, raiz, pintar, pasar, textos, caja };
  }

  const dedo = (el: HTMLElement, tipo: string, x: number, y: number, t = 0) => {
    const e = new MouseEvent(tipo, { bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(e, 'timeStamp', { value: t });
    el.dispatchEvent(e);
  };
  /** Despacio, para que cuente la distancia y no la velocidad. */
  const deslizar = (el: HTMLElement, dx: number, dy = 0, desde = 200) => {
    dedo(el, 'pointerdown', desde, 100, 0);
    dedo(el, 'pointermove', desde + dx / 2, 100 + dy / 2, 500);
    dedo(el, 'pointermove', desde + dx, 100 + dy, 1000);
    const enMedio = el.style.transform;
    dedo(el, 'pointerup', desde + dx, 100 + dy, 1000);
    return enMedio;
  };

  it('una confirmación se va sola; la información y el problema, no', () => {
    const { p, pintar, pasar, textos } = montar();
    p.uno.set({ tipo: 'ok', texto: 'Guardado' });
    pintar();
    expect(textos()).toEqual(['Guardado']);
    pasar(DURACION_OK + 500);
    expect(textos()).toEqual([]);
    for (const tipo of ['neutro', 'error'] as const) {
      p.uno.set({ tipo, texto: tipo });
      pintar();
      pasar(DURACION_OK * 20);
      expect(textos()).toEqual([tipo]);
    }
  });

  it('solo el problema interrumpe al lector de pantalla y todos se pueden cerrar sin deslizar', () => {
    const { p, pintar, pasar, caja, textos } = montar();
    p.uno.set({ tipo: 'neutro', texto: 'Dato' });
    pintar();
    expect(caja().getAttribute('role')).toBe('status');
    p.uno.set({ tipo: 'error', texto: 'Falló' });
    pintar();
    expect(caja().getAttribute('role')).toBe('alert');
    caja().querySelector<HTMLButtonElement>('[aria-label="Cerrar aviso"]')!.click();
    pasar(300);
    expect(textos()).toEqual([]);
    expect(p.cerrados).toEqual(['Falló']);
  });

  it('uno a la vez: problema, después información, después confirmación', () => {
    const { p, pintar, textos } = montar();
    p.dos.set({ tipo: 'ok', texto: 'Enviado' });
    pintar();
    expect(textos()).toEqual(['Enviado']);
    p.uno.set({ tipo: 'neutro', texto: 'Sin conexión' });
    pintar();
    expect(textos()).toEqual(['Sin conexión']);
    p.dos.set({ tipo: 'error', texto: 'Rechazada' });
    pintar();
    expect(textos()).toEqual(['Rechazada']);
    p.dos.set(null);
    pintar();
    expect(textos()).toEqual(['Sin conexión']);
  });

  it.each([-150, 150])('deslizar lo suficiente (%i px) lo quita y sigue el dedo', (dx) => {
    const { p, pintar, pasar, caja, textos } = montar();
    p.uno.set({ tipo: 'error', texto: 'Falló' });
    pintar();
    expect(deslizar(caja(), dx)).toBe(`translateX(${dx}px)`);
    pasar(300);
    expect(textos()).toEqual([]);
    expect(p.cerrados).toEqual(['Falló']);
  });

  it('deslizar poco lo devuelve a su sitio', () => {
    const { p, pintar, pasar, caja, textos } = montar();
    p.uno.set({ tipo: 'error', texto: 'Falló' });
    pintar();
    expect(deslizar(caja(), 60)).toBe('translateX(60px)');
    expect(caja().style.transform).toBe('');
    pasar(300);
    expect(textos()).toEqual(['Falló']);
    expect(p.cerrados).toEqual([]);
  });

  // Trazos medidos en un Galaxy A56: el dedo sale inclinado, en arco o con un temblor, nunca recto
  it.each([
    ['inclinado', [[-6, 4], [-12, 8], [-17, 13], [-28, 21], [-90, 68], [-160, 121]]],
    ['en arco', [[-4, 5], [-14, 13], [-36, 20], [-71, 24], [-125, 24], [-178, 22]]],
    ['con un temblor vertical al empezar', [[-1, 9], [-17, 11], [-71, 12], [-142, 12]]],
    ['a la derecha, inclinado', [[8, 7], [13, 11], [40, 33], [157, 120]]],
  ])('un dedo de verdad (%s) también lo quita', (_, puntos) => {
    const { p, pintar, pasar, caja, textos } = montar();
    p.uno.set({ tipo: 'neutro', texto: 'Sin conexión, 1 inspección guardada' });
    pintar();
    dedo(caja(), 'pointerdown', 200, 60, 0);
    puntos.forEach(([dx, dy], i) => dedo(caja(), 'pointermove', 200 + dx, 60 + dy, 150 * (i + 1)));
    const [dx, dy] = puntos.at(-1)!;
    expect(caja().style.transform).toBe(`translateX(${dx}px)`);
    dedo(caja(), 'pointerup', 200 + dx, 60 + dy, 1500);
    pasar(300);
    expect(textos()).toEqual([]);
  });

  it('un gesto vertical no lo mueve y uno desde el borde es el «volver» de Android', () => {
    const { p, pintar, pasar, caja, textos } = montar();
    p.uno.set({ tipo: 'error', texto: 'Falló' });
    pintar();
    expect(deslizar(caja(), 40, 200)).toBe('');
    expect(deslizar(caja(), 200, 0, 5)).toBe('');
    // Está fuera de las listas: si el navegador pudiera quedarse el gesto, lo cancelaría al primer temblor
    expect(caja().style.touchAction).toBe('none');
    pasar(300);
    expect(textos()).toEqual(['Falló']);
  });

  it('soltar el dedo sobre el botón después de arrastrar no lo pulsa; tocarlo sí', () => {
    const { p, pintar, caja } = montar();
    p.uno.set({ tipo: 'error', texto: 'Falló' });
    p.accion.set('Reintentar');
    pintar();
    const boton = caja().querySelector<HTMLButtonElement>('.accion')!;
    deslizar(boton, 60);
    boton.click();
    expect(p.actuados).toEqual([]);
    boton.click();
    expect(p.actuados).toEqual(['Falló']);
  });

  it('quitado, no vuelve a saltar por lo mismo aunque la pantalla se cargue otra vez; si cambia o se arregló, sí', () => {
    const { p, pintar, pasar, caja, textos } = montar();
    const aparecer = (texto: string) => {
      p.uno.set(null);
      pintar();
      p.uno.set({ tipo: 'error', texto });
      pintar();
    };
    p.clave.set('ruta');
    aparecer('Falló');
    deslizar(caja(), 150);
    pasar(300);
    aparecer('Falló');
    expect(textos()).toEqual([]);
    aparecer('Falló otra cosa');
    expect(textos()).toEqual(['Falló otra cosa']);
    TestBed.inject(TurnoAvisos).olvidar('ruta');
    aparecer('Falló');
    expect(textos()).toEqual(['Falló']);
  });

  it('en los formularios los avisos de envío esperan', () => {
    for (const url of ['/inspeccion/a1?canal=QR', '/instalacion/a1', '/ciudadano/reportar']) expect(esFormulario(url), url).toBe(true);
    for (const url of ['/ruta', '/pendientes', '/ciudadano/mis-reportes', '/escanear']) expect(esFormulario(url), url).toBe(false);
  });
});
