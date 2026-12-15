import { TestBed } from '@angular/core/testing';
import { CANALES_LECTURA, CanalLectura, CanalNfc, CanalQr, canalesDisponibles } from './canales';

describe('canales de lectura', () => {
  const canal = (nombre: 'QR' | 'NFC', disponible: boolean) =>
    ({ canal: nombre, titulo: nombre, disponible: async () => disponible, leer: async () => null }) as CanalLectura;

  it('ofrece solo los disponibles, en el orden registrado', async () => {
    const r = await canalesDisponibles([canal('NFC', false), canal('QR', true)]);
    expect(r.map((c) => c.canal)).toEqual(['QR']);
  });

  it('NFC todavía no está conectado', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: CANALES_LECTURA, useClass: CanalQr, multi: true },
        { provide: CANALES_LECTURA, useClass: CanalNfc, multi: true },
      ],
    });
    const registrados = TestBed.inject(CANALES_LECTURA);
    expect(registrados.map((c) => c.canal)).toEqual(['QR', 'NFC']);
    expect(await registrados[1].disponible()).toBe(false);
  });
});
