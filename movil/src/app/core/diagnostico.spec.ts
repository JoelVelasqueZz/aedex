import { filasDiagnostico } from './diagnostico';

describe('diagnóstico', () => {
  const base = { version: '0.1.0', plataforma: 'web', conectado: true, pendientes: 0, rechazadas: 0, ultimoEnvio: null };
  const valor = (cambios: object, nombre: string) =>
    filasDiagnostico({ ...base, ...cambios }).find((f) => f.nombre === nombre)?.valor;

  it('dice versión, dónde corre, la red y la cola', () => {
    expect(filasDiagnostico({ ...base, pendientes: 2, rechazadas: 1 })).toEqual([
      { nombre: 'Versión', valor: '0.1.0' },
      { nombre: 'Plataforma', valor: 'Navegador' },
      { nombre: 'Conexión', valor: 'Con señal' },
      { nombre: 'Por enviar', valor: '2' },
      { nombre: 'Rechazados', valor: '1' },
      { nombre: 'Último envío', valor: 'Aún ninguno' },
    ]);
  });

  it('cambia sin señal, en Android y tras un envío', () => {
    expect(valor({ conectado: false }, 'Conexión')).toBe('Sin señal');
    expect(valor({ plataforma: 'android' }, 'Plataforma')).toBe('Android');
    expect(valor({ ultimoEnvio: new Date(2026, 11, 18, 9, 5).getTime() }, 'Último envío')).toBe('18/12 09:05');
  });
});
