import { PREDETERMINADOS } from './ajustes';
import { armarExportacion, nombreExportacion, textoBytes } from './mis-datos';
import { PREFERENCIAS_PREDETERMINADAS, normalizarPreferencias } from './preferencias';

const base = {
  version: '0.1.0',
  fecha: new Date('2026-12-20T15:00:00Z'),
  usuario: { email: 'ana@example.ec', rol: 'CIUDADANO' },
  canton: 'Machala',
  ajustes: PREDETERMINADOS,
  preferencias: PREFERENCIAS_PREDETERMINADAS,
  sinEnviar: 1,
};

describe('descargar mis datos', () => {
  it('incluye la cuenta, las preferencias y los reportes propios, y nada de credenciales', () => {
    const j = JSON.parse(
      armarExportacion({ ...base, reportes: [{ id: 'r1', tipo_criadero: 'LLANTA', ubicacion: { lat: -3.258, lng: -79.955 }, estado: 'RECIBIDO' } as never] }),
    );
    expect(j.cuenta).toEqual({ correo: 'ana@example.ec', rol: 'CIUDADANO' });
    expect(j.canton_elegido).toBe('Machala');
    expect(j.mis_reportes).toHaveLength(1);
    expect(j.pendientes_de_envio).toBe(1);
    const texto = JSON.stringify(j);
    expect(texto).not.toMatch(/token|password|contrase|secret/i);
  });

  it('el personal no lleva la lista de reportes', () => {
    const j = JSON.parse(armarExportacion({ ...base, usuario: { email: 't@example.ec', rol: 'TECNICO' }, reportes: null }));
    expect('mis_reportes' in j).toBe(false);
  });

  it('el archivo lleva la fecha en el nombre', () => {
    expect(nombreExportacion(base.fecha)).toBe('aedex-mis-datos-2026-12-20.json');
  });

  it('los tamaños se leen con coma decimal', () => {
    expect(textoBytes(0)).toBe('0 B');
    expect(textoBytes(1536)).toBe('1,5 KB');
    expect(textoBytes(5 * 1024 * 1024)).toBe('5,0 MB');
    expect(textoBytes(250 * 1024 * 1024)).toBe('250 MB');
    expect(textoBytes(-1)).toBe('—');
  });
});

describe('preferencias de uso', () => {
  it('lo dañado o ajeno vuelve a lo seguro y lo válido se conserva', () => {
    expect(normalizarPreferencias(undefined)).toEqual(PREFERENCIAS_PREDETERMINADAS);
    expect(normalizarPreferencias({ calidadFoto: 'ultra', diasSinLectura: 5, estadoBandeja: 'X', noPublicarFoto: 'si' })).toEqual(PREFERENCIAS_PREDETERMINADAS);
    expect(normalizarPreferencias({ calidadFoto: 'ahorro', diasSinLectura: 14, estadoBandeja: '', noPublicarFoto: true })).toEqual({
      calidadFoto: 'ahorro', diasSinLectura: 14, estadoBandeja: '', noPublicarFoto: true, avisoSinLectura: false,
    });
  });
});
