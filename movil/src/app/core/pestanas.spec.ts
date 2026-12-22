import { routes } from '../app.routes';
import { pestanasDe } from './pestanas';

const etiquetas = (rol: string | undefined) => pestanasDe(rol).map((p) => p.etiqueta);

describe('pestanasDe', () => {
  it('el ciudadano ve Inicio, Reportar, Mis reportes y Más', () => {
    expect(etiquetas('CIUDADANO')).toEqual(['Inicio', 'Reportar', 'Mis reportes', 'Más']);
  });

  it('el personal de campo ve Hoy, Escanear, Cola y Más; el mapa va dentro de Más', () => {
    for (const rol of ['TECNICO']) expect(etiquetas(rol)).toEqual(['Hoy', 'Escanear', 'Cola', 'Más']);
    expect(pestanasDe('TECNICO').some((p) => p.tab === 'mapa')).toBe(false);
  });

  it('supervisión y administración ven Revisión, Métricas y Más; el trabajo de campo queda para el técnico', () => {
    for (const rol of ['SUPERVISOR', 'ADMIN']) {
      expect(etiquetas(rol)).toEqual(['Revisión', 'Métricas', 'Más']);
      expect(pestanasDe(rol).some((p) => p.cola)).toBe(false);
    }
  });

  it('sin sesión se usa la barra de campo y siempre son cuatro', () => {
    expect(etiquetas(undefined)).toEqual(['Hoy', 'Escanear', 'Cola', 'Más']);
    for (const rol of ['CIUDADANO', 'TECNICO', undefined]) expect(pestanasDe(rol)).toHaveLength(4);
  });

  it('solo la pestaña de la cola lleva insignia', () => {
    expect(pestanasDe('CIUDADANO').filter((p) => p.cola).map((p) => p.tab)).toEqual(['mis-reportes']);
    expect(pestanasDe('TECNICO').filter((p) => p.cola).map((p) => p.tab)).toEqual(['pendientes']);
  });

  it('cada pestaña tiene su ruta hija y su dirección', () => {
    const hijas = (ruta: (typeof routes)[number]) => (ruta.children ?? []).map((r) => r.path);
    const ciudadano = routes.find((r) => r.path === 'ciudadano')!;
    const campo = routes.find((r) => r.path === '' && r.children)!;
    for (const p of pestanasDe('CIUDADANO')) {
      expect(hijas(ciudadano)).toContain(p.tab);
      expect(p.href).toBe(`/ciudadano/${p.tab}`);
    }
    for (const p of [...pestanasDe('TECNICO'), ...pestanasDe('SUPERVISOR')]) {
      expect(hijas(campo)).toContain(p.tab);
      expect(p.href).toBe(`/${p.tab}`);
    }
  });
});
