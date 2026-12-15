import { estadoPermiso } from './permisos';

describe('estadoPermiso', () => {
  it.each([
    ['granted', 'concedido'],
    ['limited', 'concedido'],
    ['denied', 'denegado'],
    ['prompt', 'preguntar'],
    ['prompt-with-rationale', 'preguntar'],
    [undefined, 'desconocido'],
  ])('%s es %s', (valor, esperado) => expect(estadoPermiso(valor)).toBe(esperado));
});
