import { Alerta } from '../../core/alertas-api';
import { FILTROS_VACIOS, cumple, motivo } from './filtrar';

const alerta = (cambio: Partial<Alerta> = {}): Alerta => ({
  id: 'a1', regla: 'OVITRAMPA_POSITIVA', severidad: 'ALTA', zona_id: 'z-demo', inspeccion_id: 'i1', huevos: 60,
  mensaje: 'Ovitrampa con 60 huevos', ocurrida_en: '2026-12-10T15:00:00Z', creada_en: '2026-12-10T15:00:01Z', ...cambio,
});

describe('Filtros de alertas', () => {
  it('sin filtros pasa todo', () => expect(cumple(alerta(), FILTROS_VACIOS)).toBe(true));

  it.each([
    [{ severidades: ['CRITICA'] as const }, false],
    [{ severidades: ['CRITICA', 'ALTA'] as const }, true],
    [{ regla: 'ZONA_REINCIDENTE' as const }, false],
    [{ zona: 'otra' }, false],
    [{ desde: '2026-12-10', hasta: '2026-12-10' }, true],
    [{ desde: '2026-12-11' }, false],
    [{ hasta: '2026-12-09' }, false],
  ])('%j deja pasar: %s', (f, esperado) => {
    expect(cumple(alerta(), { ...FILTROS_VACIOS, ...f, severidades: [...(('severidades' in f && f.severidades) || [])] })).toBe(esperado);
  });

  it('el motivo cita el umbral que se superó', () => {
    const u = { media: 20, alta: 50 };
    expect(motivo(alerta(), u)).toContain('50 huevos o más');
    expect(motivo(alerta({ severidad: 'MEDIA', huevos: 30 }), u)).toContain('entre 20 y 49');
    expect(motivo(alerta({ severidad: 'BAJA', huevos: 5 }), u)).toContain('menos de 20');
    expect(motivo(alerta({ regla: 'CRIADERO_CON_HUEVOS' }), u)).toContain('punto crítico o una vivienda');
    expect(motivo(alerta({ regla: 'ZONA_REINCIDENTE', ovitrampas: 4 }), u)).toContain('4 ovitrampas distintas');
    expect(motivo(alerta(), null)).not.toContain('50');
  });
});
