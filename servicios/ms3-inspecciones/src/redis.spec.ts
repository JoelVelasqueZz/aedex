import { aObjeto } from './redis';

it('convierte los campos planos de un stream en objeto', () => {
  expect(aObjeto(['a', '1', 'b', '2'])).toEqual({ a: '1', b: '2' });
});
