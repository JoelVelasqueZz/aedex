import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { Visitas } from './visitas';

describe('visitas del día', () => {
  const hoy = new Date(2026, 11, 13, 9, 0);
  const manana = new Date(2026, 11, 14, 0, 5);
  let visitas: Visitas;

  beforeEach(async () => {
    await Preferences.clear();
    visitas = TestBed.inject(Visitas);
  });

  const ids = async (usuario: string, cuando = hoy) => [...(await visitas.deHoy(usuario, cuando))].sort();

  it('recuerda las trampas inspeccionadas hoy, sin repetirlas', async () => {
    await visitas.registrar('7', 'i1', 'A', hoy);
    await visitas.registrar('7', 'i2', 'b', hoy);
    await visitas.registrar('7', 'i3', 'b', hoy);
    expect(await ids('7')).toEqual(['a', 'b']);
  });

  it('dos registros a la vez no se pisan', async () => {
    await Promise.all([visitas.registrar('7', 'i1', 'a', hoy), visitas.registrar('7', 'i2', 'b', hoy)]);
    expect(await ids('7')).toEqual(['a', 'b']);
  });

  it('empieza de cero al cambiar de día', async () => {
    await visitas.registrar('7', 'i1', 'a', hoy);
    expect(await ids('7', manana)).toEqual([]);
  });

  it('cada usuario del teléfono tiene las suyas', async () => {
    await visitas.registrar('7', 'i1', 'a', hoy);
    expect(await ids('8')).toEqual([]);
  });

  it('al descartar una inspección la trampa vuelve a estar pendiente, salvo que tenga otra', async () => {
    await visitas.registrar('7', 'i1', 'a', hoy);
    await visitas.registrar('7', 'i2', 'a', hoy);
    await visitas.quitar('7', 'i1', hoy);
    expect(await ids('7')).toEqual(['a']);
    await visitas.quitar('7', 'i2', hoy);
    expect(await ids('7')).toEqual([]);
  });
});
