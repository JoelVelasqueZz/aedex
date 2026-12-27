import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Platform } from '@ionic/angular';
import { Foto, Fotos } from './fotos';

const imagen = (nombre: string) => new Blob([nombre], { type: 'image/jpeg' });

describe('Fotos', () => {
  let vista: ComponentFixture<Fotos>;
  let creadas: string[];
  let soltadas: string[];
  const el = () => vista.nativeElement as HTMLElement;
  const boton = (nombre: string) => [...el().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent!).trim() === nombre)!;
  const grande = () => el().querySelector<HTMLElement>('dialog');
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  const pulsar = async (b: HTMLElement) => {
    b.click();
    await asentar();
  };
  const mostrar = async (fotos: Foto[]) => {
    vista = TestBed.createComponent(Fotos);
    document.body.appendChild(vista.nativeElement);
    vista.componentRef.setInput('fotos', fotos);
    vista.autoDetectChanges();
    await asentar();
  };

  beforeEach(() => {
    creadas = [];
    soltadas = [];
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: () => (creadas.push(`blob:${creadas.length + 1}`), creadas.at(-1)!),
      revokeObjectURL: (u: string) => soltadas.push(u),
    }));
  });
  afterEach(() => {
    vista.nativeElement.remove();
    vi.unstubAllGlobals();
  });

  it('muestra cada miniatura con su descripción y su pie', async () => {
    await mostrar([
      { id: 'a', alt: 'Foto 1 de la visita', pie: '20/12/2026', mini: async () => imagen('a') },
      { id: 'b', alt: 'Foto 2 de la visita', mini: async () => imagen('b') },
    ]);
    expect([...el().querySelectorAll('img')].map((i) => [i.getAttribute('src'), i.alt])).toEqual([['blob:1', 'Foto 1 de la visita'], ['blob:2', 'Foto 2 de la visita']]);
    expect(el().textContent).toContain('20/12/2026');
    expect(grande()).toBeNull();
  });

  it('al tocarla se ve en grande sin volver a pedirla si ya está entera', async () => {
    const mini = vi.fn(async () => imagen('a'));
    await mostrar([{ id: 'a', alt: 'La foto', mini }]);
    await pulsar(boton('Ampliar: La foto'));
    expect(grande()!.querySelector('img')!.getAttribute('src')).toBe('blob:1');
    expect(mini).toHaveBeenCalledTimes(1);
  });

  it('en grande pide la completa y, mientras llega, deja la miniatura', async () => {
    let llegar!: (b: Blob) => void;
    await mostrar([{ id: 'a', alt: 'La foto', mini: async () => imagen('a'), completa: () => new Promise((r) => (llegar = r)) }]);
    await pulsar(boton('Ampliar: La foto'));
    expect(grande()!.querySelector('img')!.getAttribute('src')).toBe('blob:1');
    llegar(imagen('entera'));
    await asentar();
    expect(grande()!.querySelector('img')!.getAttribute('src')).toBe('blob:2');
    await pulsar(boton('Cerrar foto'));
    // La completa pesa: se suelta al cerrar; la miniatura sigue a la vista
    expect(soltadas).toEqual(['blob:2']);
  });

  it('si la completa falla lo dice y sigue la miniatura', async () => {
    await mostrar([{ id: 'a', alt: 'La foto', mini: async () => imagen('a'), completa: async () => Promise.reject(new Error('x')) }]);
    await pulsar(boton('Ampliar: La foto'));
    expect(grande()!.querySelector('img')!.getAttribute('src')).toBe('blob:1');
    expect(grande()!.textContent).toContain('No se pudo cargar en tamaño completo');
  });

  it('una completa que llega después de cerrar no deja nada en memoria', async () => {
    let llegar!: (b: Blob) => void;
    await mostrar([{ id: 'a', alt: 'La foto', mini: async () => imagen('a'), completa: () => new Promise((r) => (llegar = r)) }]);
    await pulsar(boton('Ampliar: La foto'));
    await pulsar(boton('Cerrar foto'));
    llegar(imagen('tarde'));
    await asentar();
    expect(creadas).toEqual(['blob:1']);
    expect(grande()).toBeNull();
  });

  it('Escape cierra solo la foto, no lo que hay detrás, y devuelve el foco', async () => {
    await mostrar([{ id: 'a', alt: 'La foto', mini: async () => imagen('a') }]);
    const detras = vi.fn();
    el().addEventListener('keydown', detras);
    const origen = boton('Ampliar: La foto');
    await pulsar(origen);
    grande()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await asentar();
    expect(grande()).toBeNull();
    expect(detras).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(origen);
  });

  it('el «volver» de Android cierra la foto antes que la pantalla', async () => {
    let volver: (() => void) | undefined;
    const quitar = vi.fn(() => (volver = undefined));
    vi.spyOn(TestBed.inject(Platform).backButton, 'subscribeWithPriority').mockImplementation((prioridad, accion) => {
      expect(prioridad).toBeGreaterThan(100);
      volver = () => void accion(() => {});
      return { unsubscribe: quitar } as never;
    });
    await mostrar([{ id: 'a', alt: 'La foto', mini: async () => imagen('a') }]);
    expect(volver).toBeUndefined();
    await pulsar(boton('Ampliar: La foto'));
    volver!();
    await asentar();
    expect(grande()).toBeNull();
    expect(quitar).toHaveBeenCalled();
  });

  it('si falla lo dice y «Reintentar» la vuelve a pedir', async () => {
    const mini = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(imagen('a'));
    await mostrar([{ id: 'a', alt: 'La foto', mini }]);
    expect(el().querySelector('[role=alert]')!.textContent).toContain('No se pudo cargar la foto');
    await pulsar(boton('Reintentar'));
    expect(el().querySelector('[role=alert]')).toBeNull();
    expect(el().querySelector('img')).toBeTruthy();
  });

  it('con las mismas fotos no las vuelve a pedir; con otras, suelta las anteriores', async () => {
    const mini = vi.fn(async () => imagen('a'));
    await mostrar([{ id: 'a', alt: 'La foto', mini }]);
    vista.componentRef.setInput('fotos', [{ id: 'a', alt: 'La foto', mini }]);
    await asentar();
    expect(mini).toHaveBeenCalledTimes(1);
    vista.componentRef.setInput('fotos', [{ id: 'b', alt: 'Otra', mini }]);
    await asentar();
    expect(soltadas).toEqual(['blob:1']);
    expect(el().querySelectorAll('img')).toHaveLength(1);
  });

  it('al irse suelta todas, también la que aún venía de camino', async () => {
    let llegar!: (b: Blob) => void;
    await mostrar([
      { id: 'a', alt: 'Una', mini: async () => imagen('a') },
      { id: 'b', alt: 'Otra', mini: () => new Promise((r) => (llegar = r)) },
    ]);
    vista.destroy();
    llegar(imagen('b'));
    await new Promise((r) => setTimeout(r));
    expect(soltadas).toEqual(['blob:1']);
    expect(creadas).toEqual(['blob:1']);
  });
});
