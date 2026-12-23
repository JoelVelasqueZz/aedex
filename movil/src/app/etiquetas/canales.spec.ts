import { TestBed } from '@angular/core/testing';
import { CANALES_LECTURA, CanalLectura, CanalNfc, CanalQr, canalesDisponibles, saleSinLeer } from './canales';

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

  // Medido en un Galaxy A56: la X del lector de Google responde «canceled»; el gesto de volver, lo otro
  it('salir del lector sin leer no es un fallo, ni con su X ni con el gesto de volver', () => {
    expect(saleSinLeer(new Error('scan canceled.'))).toBe(true);
    expect(saleSinLeer(new Error('Failed to scan code.'))).toBe(true);
    expect(saleSinLeer(new Error('Ese código QR no es una etiqueta de AEDEX'))).toBe(false);
    expect(saleSinLeer(new Error('Permission denied'))).toBe(false);
  });
});
