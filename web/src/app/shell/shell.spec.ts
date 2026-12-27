import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ContadorAlertas } from '../core/alertas';
import { Canton } from '../core/canton';
import { FlujoAlertas } from '../core/flujo-alertas';
import { Preferencias } from '../core/preferencias';
import { sinDatosEn, token } from '../testing/pruebas';
import { servidorSSE } from '../testing/pruebas-sse';
import { AVISO_INACTIVIDAD_MS, INACTIVIDAD_MS, Sesion } from '../core/sesion';
import { Sonido } from '../core/sonido';
import { Tema } from '../core/tema';
import { Shell } from './shell';

const API = 'http://127.0.0.1:8080/api/notificaciones';

describe('Barra superior', () => {
  let vista: ComponentFixture<Shell>;
  let api: HttpTestingController;
  let servidor: ReturnType<typeof servidorSSE>;
  const el = () => vista.nativeElement as HTMLElement;
  const $ = <T extends Element = HTMLElement>(s: string) => el().querySelector<T & HTMLElement>(s)!;
  const todos = (s: string) => [...el().querySelectorAll<HTMLElement>(s)];
  const asentar = async () => {
    await new Promise((r) => setTimeout(r));
    await vista.whenStable();
  };
  /** Alertas de hace un día; `viejas` añade otras de hace 8, que no se cuentan. `null` responde con error. */
  const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
  const paginaDe = (n: number, viejas = 0) =>
    Array.from({ length: n + viejas }, (_, i) => ({ id: `${n}-${i}`, ocurrida_en: hace(i < n ? 1 : 8), creada_en: hace(i < n ? 1 : 8) }));
  const responder = async (totales: Record<string, number> | null, viejas = 0) => {
    for (const p of api.match((r) => r.urlWithParams.startsWith(`${API}?`))) {
      const severidad = new URL(p.request.urlWithParams).searchParams.get('severidad')!;
      expect(p.request.urlWithParams).toContain('tamano=100');
      const items = paginaDe(totales?.[severidad] ?? 0, viejas);
      if (totales) p.flush({ items, pagina: 1, tamano: 100, total: items.length });
      else p.flush({}, { status: 503, statusText: 'x' });
    }
    await asentar();
  };
  const crear = async (rol = 'ADMIN', totales: Record<string, number> | null = { CRITICA: 2, ALTA: 3 }, viejas = 0) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    servidor = servidorSSE();
    TestBed.inject(Sesion).usar(token({ rol, email: 'ana@test.ec' }));
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Shell);
    vista.autoDetectChanges();
    await asentar();
    await responder(totales, viejas);
  };
  const usuario = () => $<HTMLButtonElement>('.chip-usuario');
  const abrirMenu = async () => {
    usuario().click();
    await asentar();
  };
  const enMenu = () => todos('.menu-usuario:not([hidden]) a, .menu-usuario:not([hidden]) button').map((e) => e.textContent!.trim());

  afterEach(() => {
    TestBed.inject(Sesion).usar(null);
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('Usuarios está en el menú principal, solo para quien administra', async () => {
    await crear('ADMIN');
    expect(todos('nav a')).toHaveLength(9);
    const ultimo = todos('nav a').at(-1)!;
    expect(ultimo.querySelector('.texto')!.textContent).toBe('Usuarios');
    expect(ultimo.getAttribute('href')).toBe('/usuarios');
  });

  it('supervisión tiene las ocho pestañas y el contenido principal', async () => {
    await crear('SUPERVISOR');
    expect(todos('nav a app-icono svg')).toHaveLength(8);
    expect(todos('nav a').map((a) => a.querySelector('.texto')!.textContent)).toEqual(['Resumen', 'Pronóstico', 'Mapa', 'Ovitrampas', 'Técnicos', 'Inspecciones', 'Reportes', 'Alertas']);
    expect($('main#contenido')).toBeTruthy();
    expect($('.saltar')).toBeTruthy();
  });

  it.each([
    ['ADMIN', ['Ajustes', 'Cerrar sesión']],
    ['SUPERVISOR', ['Ajustes', 'Cerrar sesión']],
  ])('menú de %s: %j', async (rol, esperado) => {
    await crear(rol);
    expect(usuario().getAttribute('aria-expanded')).toBe('false');
    expect(enMenu()).toEqual([]);
    await abrirMenu();
    expect(usuario().getAttribute('aria-expanded')).toBe('true');
    expect(enMenu()).toEqual(esperado);
    expect($('.menu-usuario').textContent).toContain('ana@test.ec');
  });

  it('lleva siempre el pie de demo académica', async () => {
    await crear();
    expect($('app-pie-demo').textContent!.trim()).toBe('Demo académica · reportes e inspecciones simulados');
  });

  it('Escape cierra el menú y devuelve el foco al botón', async () => {
    await crear();
    await abrirMenu();
    $('.menu-usuario a').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await asentar();
    expect(enMenu()).toEqual([]);
    expect(document.activeElement).toBe(usuario());
  });

  it('cuenta solo críticas y altas, y lo dice con palabras', async () => {
    await crear();
    expect($('.contador').textContent!.trim()).toBe('5');
    expect($('.contador').getAttribute('aria-label')).toBe('5 alertas críticas y altas en los últimos 7 días');
  });

  it('cuenta los mismos 7 días que la pantalla de Alertas: las anteriores no suman', async () => {
    await crear('ADMIN', { CRITICA: 1, ALTA: 4 }, 12);
    expect($('.contador').textContent!.trim()).toBe('5');
  });

  it('con más de una página sigue contando hasta salir de la semana', async () => {
    await crear('ADMIN', { CRITICA: 0, ALTA: 100 });
    const segunda = api.match((r) => r.urlWithParams.includes('pagina=2'));
    expect(segunda.map((p) => p.request.params.get('severidad'))).toEqual(['ALTA']);
    segunda[0].flush({ items: paginaDe(3, 5), total: 108 });
    await asentar();
    expect($('.contador').textContent!.trim()).toBe('103');
  });

  it('respeta las severidades elegidas en Ajustes', async () => {
    localStorage.setItem('vt-panel-preferencias', JSON.stringify({ severidades: ['ALTA', 'BAJA'] }));
    await crear();
    expect($('.contador').textContent!.trim()).toBe('3');
  });

  it('si la consulta falla no muestra número', async () => {
    await crear('ADMIN', null);
    expect(el().querySelector('.contador')).toBeNull();
  });

  const alerta = (id: string, severidad: string) =>
    `id: ${id}\nevent: alerta\ndata: ${JSON.stringify({ id, severidad, mensaje: `Ovitrampa con 60 huevos (${id})` })}\n\n`;
  const llega = async (texto: string) => {
    servidor.conexiones[0].enviar(texto);
    await asentar();
  };

  it('no sondea: recuenta cuando llega una alerta, una sola vez, y la anuncia', async () => {
    await crear();
    const tocar = vi.spyOn(TestBed.inject(Sonido), 'tocar').mockImplementation(() => {});
    expect(servidor.conexiones).toHaveLength(1);
    await llega(alerta('a1', 'ALTA') + alerta('a1', 'ALTA'));
    await responder({ CRITICA: 2, ALTA: 4 });
    expect($('.contador').textContent!.trim()).toBe('6');
    expect(tocar).toHaveBeenCalledTimes(1);
    expect($('.avisos').textContent).toContain('Ovitrampa con 60 huevos (a1)');
    $<HTMLButtonElement>('.avisos .cerrar').click();
    await asentar();
    expect($('.avisos app-aviso-flotante')).toBeNull();
  });

  it('una severidad oculta en Ajustes ni avisa ni suena', async () => {
    localStorage.setItem('vt-panel-preferencias', JSON.stringify({ severidades: ['CRITICA'] }));
    await crear();
    const tocar = vi.spyOn(TestBed.inject(Sonido), 'tocar').mockImplementation(() => {});
    await llega(alerta('a2', 'BAJA'));
    expect($('.avisos app-aviso-flotante')).toBeNull();
    expect(tocar).not.toHaveBeenCalled();
  });

  it('«Ver» deja la alerta lista para abrirla y va a Alertas', async () => {
    await crear();
    vi.spyOn(TestBed.inject(Sonido), 'tocar').mockImplementation(() => {});
    const ir = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await llega(alerta('a3', 'MEDIA'));
    $<HTMLButtonElement>('.avisos .ver').click();
    expect(TestBed.inject(ContadorAlertas).porAbrir()?.id).toBe('a3');
    expect(ir).toHaveBeenCalledWith('/alertas');
  });

  it('al destruirse la barra se cierra el flujo', async () => {
    await crear();
    vista.destroy();
    expect(servidor.conexiones[0].signal.aborted).toBe(true);
    expect(TestBed.inject(FlujoAlertas).estado()).toBe('cerrado');
  });

  const canton = () => $<HTMLButtonElement>('.boton-canton');

  it('no usa selectores nativos en la barra', async () => {
    await crear();
    expect(el().querySelectorAll('header select')).toHaveLength(0);
  });

  it('el menú avisa de un cantón sin datos, y solo de ese', async () => {
    const restaurar = sinDatosEn('atahualpa');
    try {
      await crear();
      canton().click();
      await asentar();
      const avisados = todos('.lista-canton button').filter((b) => b.textContent!.includes('sin datos'));
      expect(avisados).toHaveLength(1);
      expect(avisados[0].textContent).toContain('Atahualpa');
    } finally {
      restaurar();
    }
  });

  it('el menú de cantón cambia el cantón compartido y empieza en el de Ajustes', async () => {
    localStorage.setItem('vt-panel-preferencias', JSON.stringify({ canton: 'pasaje' }));
    await crear();
    expect(canton().textContent).toContain('Pasaje');
    expect(canton().getAttribute('aria-label')).toBe('Cantón: Pasaje');
    expect(canton().getAttribute('aria-expanded')).toBe('false');
    canton().click();
    await asentar();
    const opciones = todos('.lista-canton button');
    expect(opciones).toHaveLength(15);
    expect($('.lista-canton [aria-current=true]').textContent).toContain('Pasaje');
    expect(opciones[12].textContent).toContain('Atahualpa');
    expect(opciones[12].textContent).not.toContain('sin datos');
    opciones[0].click();
    await asentar();
    expect(TestBed.inject(Canton).actual().id).toBe('el-oro');
    expect(TestBed.inject(Preferencias).valor().canton).toBe('pasaje');
    expect(canton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(canton());
  });

  it('Escape cierra el menú de cantón', async () => {
    await crear();
    canton().click();
    await asentar();
    $('.lista-canton button').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await asentar();
    expect(canton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(canton());
  });

  it('el botón de tema rota sistema, claro y oscuro, y dice cuál está puesto', async () => {
    await crear();
    const boton = () => $<HTMLButtonElement>('.boton-tema');
    expect(boton().getAttribute('aria-label')).toBe('Tema: Sistema. Cambiar a Claro');
    for (const [tema, texto] of [['claro', 'Tema: Claro. Cambiar a Oscuro'], ['oscuro', 'Tema: Oscuro. Cambiar a Sistema'], ['sistema', 'Tema: Sistema. Cambiar a Claro']]) {
      boton().click();
      await asentar();
      expect(TestBed.inject(Tema).apariencia()).toBe(tema);
      expect(boton().getAttribute('aria-label')).toBe(texto);
    }
  });

  it('cerrar sesión borra la sesión', async () => {
    await crear();
    await abrirMenu();
    const ir = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    todos('.menu-usuario button')[0].click();
    expect(ir).toHaveBeenCalledWith('/login');
    expect(TestBed.inject(Sesion).usuario()).toBeNull();
  });

  it('en móvil, el menú se pliega', async () => {
    await crear();
    const boton = $('.hamburguesa');
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    boton.click();
    await asentar();
    expect(boton.getAttribute('aria-expanded')).toBe('true');
  });

  describe('aviso de inactividad', () => {
    afterEach(() => vi.useRealTimers());
    const inactivo = async () => {
      await crear();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      TestBed.inject(Sesion).usar(token({ rol: 'ADMIN', exp: Math.floor(Date.now() / 1000) + 86_400 }));
      await vi.advanceTimersByTimeAsync(INACTIVIDAD_MS - AVISO_INACTIVIDAD_MS);
      vista.detectChanges();
    };

    it('muestra un diálogo accesible con el foco en seguir y Seguir conectado lo cierra', async () => {
      await inactivo();
      const dialogo = $('[role="dialog"]');
      expect(dialogo.getAttribute('aria-modal')).toBe('true');
      expect(dialogo.textContent).toContain('¿Sigues ahí?');
      expect(document.activeElement?.textContent).toContain('Seguir conectado');

      (document.activeElement as HTMLElement).click();
      vista.detectChanges();
      expect(el().querySelector('[role="dialog"]')).toBeNull();
      expect(TestBed.inject(Sesion).usuario()).not.toBeNull();
    });

    it('Escape sigue conectado y Cerrar sesión termina la sesión', async () => {
      await inactivo();
      $('[role="dialog"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      vista.detectChanges();
      expect(el().querySelector('[role="dialog"]')).toBeNull();

      await vi.advanceTimersByTimeAsync(INACTIVIDAD_MS - AVISO_INACTIVIDAD_MS);
      vista.detectChanges();
      todos('[role="dialog"] button')[0].click();
      expect(TestBed.inject(Sesion).usuario()).toBeNull();
    });

    it('Tab no sale del diálogo', async () => {
      await inactivo();
      const botones = todos('[role="dialog"] button');
      botones[1].focus();
      const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      botones[1].dispatchEvent(tab);
      expect(tab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(botones[0]);
    });
  });
});
