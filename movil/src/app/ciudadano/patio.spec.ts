import { TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Patio, claveSemana, inicioDeSemana, insigniasDe, itemsDe, semanasSeguidas } from './patio';
import { ID_RECORDATORIO, PLAN_PREDETERMINADO, Recordatorio, opcionesRecordatorio, planValido } from './recordatorio';
import { ALTO, ANCHO, ColoresTarjeta, Lienzo, dibujarTarjeta, textosTarjeta } from './tarjeta';

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    requestPermissions: vi.fn(), schedule: vi.fn(), cancel: vi.fn(),
    changeExactNotificationSetting: vi.fn(), checkExactNotificationSetting: vi.fn(),
  },
}));

const ids = (hoy: Date, elNino = false) => itemsDe(hoy, elNino).map((i) => i.id);

describe('lista del patio', () => {
  it('la temporada de lluvias (enero a mayo) agrega la revisión después de cada lluvia', () => {
    for (const mes of [0, 1, 2, 3, 4]) expect(ids(new Date(2026, mes, 10))).toContain('lluvia');
    for (const mes of [5, 8, 11]) expect(ids(new Date(2026, mes, 10))).not.toContain('lluvia');
  });

  it('El Niño fuerte agrega una revisión a mitad de semana, y solo entonces', () => {
    expect(ids(new Date(2026, 6, 10), true)).toContain('nino');
    expect(ids(new Date(2026, 6, 10), false)).not.toContain('nino');
    expect(ids(new Date(2026, 1, 10), true)).toEqual(['tanques', 'floreros', 'bajo-techo', 'canaletas', 'lluvia', 'nino']);
  });

  it('la semana empieza el domingo', () => {
    expect(claveSemana(new Date(2026, 11, 20))).toBe('2026-12-20'); // domingo
    expect(claveSemana(new Date(2026, 11, 26))).toBe('2026-12-20'); // sábado
    expect(claveSemana(new Date(2026, 11, 27))).toBe('2026-12-27');
    expect(inicioDeSemana(new Date(2026, 0, 1)).getDay()).toBe(0);
  });

  it('las semanas seguidas cuentan hacia atrás y la semana en curso no corta la racha', () => {
    const completas = new Set(['2026-12-06', '2026-12-13']);
    expect(semanasSeguidas(completas, new Date(2026, 11, 17))).toBe(2); // 13/12 completa, la actual (13) cuenta
    expect(semanasSeguidas(completas, new Date(2026, 11, 24))).toBe(2); // la actual (20/12) aún no, pero la anterior sí
    expect(semanasSeguidas(completas, new Date(2026, 11, 31))).toBe(0); // se saltó una semana
    expect(semanasSeguidas(new Set(), new Date(2026, 11, 20))).toBe(0);
  });

  it('las insignias premian la constancia, sin comparar con nadie', () => {
    expect(insigniasDe(0, 0).every((i) => !i.ganada)).toBe(true);
    expect(insigniasDe(1, 1).filter((i) => i.ganada).map((i) => i.id)).toEqual(['primera']);
    expect(insigniasDe(5, 4).filter((i) => i.ganada).map((i) => i.id)).toEqual(['primera', 'cuatro']);
    expect(insigniasDe(12, 12).every((i) => i.ganada)).toBe(true);
  });
});

describe('Patio (lo marcado queda en el teléfono)', () => {
  beforeEach(() => localStorage.clear());

  it('marca, completa la semana y gana la primera insignia; una nueva semana empieza vacía', async () => {
    const p = TestBed.inject(Patio);
    const lunes = new Date(2026, 11, 14);
    await p.cargar(lunes, false);
    expect(p.hechos()).toBe(0);
    for (const i of p.lista()) await p.alternar(i.id);
    expect(p.completa()).toBe(true);
    expect(p.insignias().find((i) => i.id === 'primera')?.ganada).toBe(true);
    await p.alternar('tanques'); // al desmarcar deja de estar completa
    expect(p.completa()).toBe(false);
    expect(p.hechos()).toBe(p.lista().length - 1);

    await p.cargar(new Date(2026, 11, 22), false);
    expect(p.hechos()).toBe(0);
  });

  it('lo marcado se recupera al abrir de nuevo y se puede ocultar las insignias', async () => {
    const p = TestBed.inject(Patio);
    await p.cargar(new Date(2026, 11, 14), false);
    await p.alternar('floreros');
    await p.verInsignias(false);
    TestBed.resetTestingModule();
    const q = TestBed.inject(Patio);
    await q.cargar(new Date(2026, 11, 15), false);
    expect(q.marcados().has('floreros')).toBe(true);
    expect(q.insigniasVisibles()).toBe(false);
  });
});

describe('recordatorio semanal', () => {
  const nativo = (si: boolean) => vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(si);
  const plugin = vi.mocked(LocalNotifications);

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });
  afterEach(() => vi.restoreAllMocks());

  it('programa un solo aviso semanal, sin pedir alarma exacta', () => {
    const [n] = opcionesRecordatorio({ dia: 7, hora: 16, minuto: 0 }).notifications;
    expect(n.id).toBe(ID_RECORDATORIO);
    expect(n.schedule).toEqual({ on: { weekday: 7, hour: 16, minute: 0 }, allowWhileIdle: false });
    expect(n.isExactNotification).toBe(false);
    expect(JSON.stringify(n)).not.toMatch(/every|repeats/i);
    expect(opcionesRecordatorio(PLAN_PREDETERMINADO).notifications).toHaveLength(1);
  });

  it('al activar pide el permiso de notificaciones (diálogo del sistema) y nunca toca el ajuste de alarma exacta', async () => {
    nativo(true);
    plugin.requestPermissions.mockResolvedValue({ display: 'granted' });
    plugin.cancel.mockResolvedValue(undefined);
    plugin.schedule.mockResolvedValue({ notifications: [] });
    expect(await TestBed.inject(Recordatorio).activar(PLAN_PREDETERMINADO)).toBe('activado');
    expect(plugin.requestPermissions).toHaveBeenCalledTimes(1);
    expect(plugin.requestPermissions.mock.invocationCallOrder[0]).toBeLessThan(plugin.schedule.mock.invocationCallOrder[0]);
    expect(plugin.changeExactNotificationSetting).not.toHaveBeenCalled();
    expect(plugin.checkExactNotificationSetting).not.toHaveBeenCalled();
  });

  it('valida el plan guardado', () => {
    expect(planValido({ dia: 1, hora: 9, minuto: 0 })).toBe(true);
    for (const malo of [null, {}, { dia: 0, hora: 9, minuto: 0 }, { dia: 8, hora: 9, minuto: 0 }, { dia: 1, hora: 24, minuto: 0 }, { dia: 1, hora: 9, minuto: 60 }, { dia: 1.5, hora: 9, minuto: 0 }]) {
      expect(planValido(malo)).toBe(false);
    }
  });

  it('en el navegador no programa nada y lo dice', async () => {
    nativo(false);
    const r = TestBed.inject(Recordatorio);
    expect(r.disponible).toBe(false);
    expect(await r.activar(PLAN_PREDETERMINADO)).toBe('no-disponible');
    expect(plugin.schedule).not.toHaveBeenCalled();
    expect(r.plan()).toBeNull();
  });

  it('sin permiso de notificaciones no programa ni guarda el plan', async () => {
    nativo(true);
    plugin.requestPermissions.mockResolvedValue({ display: 'denied' });
    const r = TestBed.inject(Recordatorio);
    expect(await r.activar(PLAN_PREDETERMINADO)).toBe('sin-permiso');
    expect(plugin.schedule).not.toHaveBeenCalled();
    expect(r.plan()).toBeNull();
  });

  it('con permiso reemplaza el aviso anterior, lo recuerda y se puede quitar', async () => {
    nativo(true);
    plugin.requestPermissions.mockResolvedValue({ display: 'granted' });
    const r = TestBed.inject(Recordatorio);
    const plan = { dia: 4, hora: 19, minuto: 0 };
    expect(await r.activar(plan)).toBe('activado');
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: ID_RECORDATORIO }] });
    expect(plugin.schedule).toHaveBeenCalledTimes(1);
    expect(plugin.schedule).toHaveBeenCalledWith(opcionesRecordatorio(plan));

    TestBed.resetTestingModule();
    const otro = TestBed.inject(Recordatorio);
    await otro.cargar();
    expect(otro.plan()).toEqual(plan);
    await otro.desactivar();
    expect(plugin.cancel).toHaveBeenCalledTimes(2);
    expect(otro.plan()).toBeNull();
  });
});

describe('tarjeta para compartir', () => {
  const colores: ColoresTarjeta = { fondo: 'white', texto: 'black', acento: 'teal', suave: 'gray' };

  function dibujar(hechos: number, total: number) {
    const textos: string[] = [];
    const lienzo: Lienzo = { fillStyle: '', font: '', textAlign: 'start', fillRect: vi.fn(), fillText: (t) => void textos.push(t) };
    dibujarTarjeta(lienzo, textosTarjeta(hechos, total, new Date(2026, 11, 22)), colores);
    return { textos, lienzo };
  }

  it('dice que se revisó el patio, la semana y el avance', () => {
    expect(textosTarjeta(5, 5, new Date(2026, 11, 22))).toEqual({
      titulo: 'Revisé mi patio esta semana',
      semana: 'Semana del 20 de diciembre',
      avance: '5 de 5 revisiones hechas',
      pie: 'AEDEX · Vigilancia del dengue en El Oro',
    });
    expect(textosTarjeta(2, 5, new Date(2026, 11, 22)).titulo).toBe('Estoy revisando mi patio');
  });

  it('la imagen no lleva ubicación, coordenadas, cantón ni nombre', () => {
    const { textos } = dibujar(5, 5);
    expect(textos).toHaveLength(4);
    const todo = textos.join(' ');
    expect(todo).not.toMatch(/-?\d+\.\d{3,}/); // coordenadas
    expect(todo).not.toMatch(/lat|lng|gps|ubicaci|cant[oó]n|machala|@/i);
    expect(textos.every((t) => t.length < 60)).toBe(true);
  });

  it('se dibuja entera sobre un lienzo cuadrado', () => {
    const { lienzo } = dibujar(1, 5);
    expect(lienzo.fillRect).toHaveBeenCalledWith(0, 0, ANCHO, ALTO);
    expect(ANCHO).toBe(ALTO);
  });
});
