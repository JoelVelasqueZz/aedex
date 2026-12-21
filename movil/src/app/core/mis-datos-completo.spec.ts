import { PREDETERMINADOS } from './ajustes';
import { armarExportacion } from './mis-datos';
import { PREFERENCIAS_PREDETERMINADAS } from './preferencias';
import { resumenRecordatorio } from '../ciudadano/recordatorio';

const base = {
  version: '0.1.0',
  fecha: new Date('2026-12-20T15:00:00Z'),
  usuario: { email: 'ana@example.ec', rol: 'CIUDADANO' },
  canton: 'Machala',
  ajustes: PREDETERMINADOS,
  preferencias: PREFERENCIAS_PREDETERMINADAS,
  sinEnviar: 0,
};
const reporte = (extra: object = {}) => ({ id: 'r', tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 }, estado: 'RECIBIDO', ...extra }) as never;

describe('descargar mis datos: recordatorio, patio y publicar_foto', () => {
  it('cada reporte lleva publicar_foto: true salvo que se haya pedido no publicar', () => {
    const j = JSON.parse(armarExportacion({ ...base, reportes: [reporte(), reporte({ publicar_foto: false }), reporte({ publicar_foto: true })] }));
    expect(j.mis_reportes.map((r: { publicar_foto: boolean }) => r.publicar_foto)).toEqual([true, false, true]);
  });

  it('incluye el recordatorio semanal con día y franja', () => {
    const j = JSON.parse(armarExportacion({ ...base, reportes: [], recordatorio: resumenRecordatorio({ dia: 4, hora: 16, minuto: 0 }) }));
    expect(j.recordatorio_semanal).toEqual({ activo: true, dia: 'Miércoles', franja: 'Tarde', hora: '16:00' });
    expect(JSON.parse(armarExportacion({ ...base, reportes: [], recordatorio: resumenRecordatorio(null) })).recordatorio_semanal).toEqual({ activo: false });
  });

  it('incluye «Mi patio» con el estado de cada acción', () => {
    const j = JSON.parse(
      armarExportacion({
        ...base, reportes: [],
        patio: { semana: '2026-12-20', completa: false, semanasCompletas: 2, items: [{ id: 'tanques', texto: 'Tapa los tanques', hecho: true }, { id: 'canaletas', texto: 'Limpia las canaletas', hecho: false }] },
      }),
    );
    expect(j.mi_patio).toEqual({
      semana: '2026-12-20', lista_completa: false, semanas_completas: 2,
      lista: [{ id: 'tanques', texto: 'Tapa los tanques', hecho: true }, { id: 'canaletas', texto: 'Limpia las canaletas', hecho: false }],
    });
  });

  it('el personal no lleva recordatorio ni patio, y nada de esto trae token ni contraseña', () => {
    const j = JSON.parse(armarExportacion({ ...base, usuario: { email: 't@example.ec', rol: 'TECNICO' }, reportes: null }));
    expect('recordatorio_semanal' in j || 'mi_patio' in j).toBe(false);
    const completo = armarExportacion({
      ...base, reportes: [reporte()], recordatorio: resumenRecordatorio({ dia: 1, hora: 9, minuto: 0 }),
      patio: { semana: '2026-12-20', completa: true, semanasCompletas: 1, items: [] },
    });
    expect(completo).not.toMatch(/token|password|contrase|secret|authorization/i);
  });
});
