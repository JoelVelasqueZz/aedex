import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AvisoFlotante } from './aviso';
import { Paginacion } from './paginacion';
import { PanelLateral } from './panel-lateral';

@Component({
  imports: [PanelLateral],
  template: `
    <button id="origen" type="button" (click)="abierto.set(true)">Abrir</button>
    @if (abierto()) {
      <app-panel-lateral titulo="Detalle" (cerrar)="abierto.set(false)"><p>Contenido</p></app-panel-lateral>
    }
  `,
})
class Anfitrion {
  readonly abierto = signal(false);
}

describe('Panel lateral', () => {
  const abrir = async () => {
    const vista = TestBed.createComponent(Anfitrion);
    document.body.appendChild(vista.nativeElement);
    vista.autoDetectChanges();
    const el = vista.nativeElement as HTMLElement;
    const origen = el.querySelector<HTMLButtonElement>('#origen')!;
    origen.focus();
    origen.click();
    await vista.whenStable();
    return { vista, el, origen };
  };

  it('es un diálogo con nombre y recibe el foco', async () => {
    const { el } = await abrir();
    const dialogo = el.querySelector('[role=dialog]')!;
    const titulo = el.querySelector(`#${dialogo.getAttribute('aria-labelledby')}`)!;
    expect(titulo.textContent).toBe('Detalle');
    expect(document.activeElement).toBe(dialogo);
  });

  it.each(['Escape', 'boton'])('se cierra con %s y devuelve el foco', async (modo) => {
    const { vista, el, origen } = await abrir();
    if (modo === 'Escape') el.querySelector('[role=dialog]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    else el.querySelector<HTMLButtonElement>('.cerrar')!.click();
    await vista.whenStable();
    expect(el.querySelector('[role=dialog]')).toBeNull();
    expect(document.activeElement).toBe(origen);
  });
});

describe('Paginación', () => {
  const crear = async (pagina: number, total: number) => {
    const vista = TestBed.createComponent(Paginacion);
    vista.componentRef.setInput('pagina', pagina);
    vista.componentRef.setInput('tamano', 20);
    vista.componentRef.setInput('total', total);
    await vista.whenStable();
    const el = vista.nativeElement as HTMLElement;
    const [antes, despues] = el.querySelectorAll('button');
    return { vista, antes, despues, texto: el.textContent!.replace(/\s+/g, ' ') };
  };

  it('dice qué tramo se ve y bloquea los extremos', async () => {
    const primera = await crear(1, 45);
    expect(primera.texto).toContain('1–20 de 45');
    expect(primera.antes.disabled).toBe(true);
    const ultima = await crear(3, 45);
    expect(ultima.texto).toContain('41–45 de 45');
    expect(ultima.despues.disabled).toBe(true);
  });

  it('pide la página siguiente', async () => {
    const { vista, despues } = await crear(1, 45);
    const pedidas: number[] = [];
    vista.componentInstance.cambiar.subscribe((p) => pedidas.push(p));
    despues.click();
    expect(pedidas).toEqual([2]);
  });
});

describe('Aviso flotante', () => {
  afterEach(() => vi.useRealTimers());

  it('se cierra solo a los 8 segundos', () => {
    vi.useFakeTimers();
    const vista = TestBed.createComponent(AvisoFlotante);
    let cerrado = 0;
    vista.componentInstance.cerrar.subscribe(() => cerrado++);
    vista.detectChanges();
    vi.advanceTimersByTime(7_999);
    expect(cerrado).toBe(0);
    vi.advanceTimersByTime(1);
    expect(cerrado).toBe(1);
  });

  it('al destruirse no deja temporizadores', () => {
    vi.useFakeTimers();
    const vista = TestBed.createComponent(AvisoFlotante);
    vista.detectChanges();
    const antes = vi.getTimerCount();
    vista.destroy();
    expect(vi.getTimerCount()).toBeLessThan(antes);
  });
});
