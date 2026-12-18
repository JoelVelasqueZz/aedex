import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { Demo } from './demo';
import { TRAMPAS_DEMO, TRAMPA_QUE_RECHAZA, ZONAS_DEMO } from './demo-datos';
import { demoInterceptor } from './demo.interceptor';

describe('demoInterceptor', () => {
  let http: HttpClient;
  let servidor: HttpTestingController;
  let demo: Demo;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([demoInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    servidor = TestBed.inject(HttpTestingController);
    demo = TestBed.inject(Demo);
    await demo.poner('datos', false);
    await demo.poner('sinSenal', false);
  });
  afterEach(() => servidor.verify());

  const inspeccion = (objeto_id: string) => {
    const cuerpo = new FormData();
    cuerpo.append('datos', JSON.stringify({ objeto_id }));
    return firstValueFrom(http.post('/api/inspecciones', cuerpo, { observe: 'response' }));
  };
  const fallo = (p: Promise<unknown>) => p.then(() => null, (e: HttpErrorResponse) => e);

  it('apagado no toca nada', () => {
    http.get('/api/trampas').subscribe();
    servidor.expectOne('/api/trampas').flush([]);
  });

  it('con datos de demostración responde trampas y zonas sin salir del teléfono', async () => {
    await demo.poner('datos', true);
    expect(await firstValueFrom(http.get('/api/trampas'))).toEqual(TRAMPAS_DEMO);
    expect(await firstValueFrom(http.get('/api/zonas'))).toEqual(ZONAS_DEMO);
    expect(TRAMPAS_DEMO).toHaveLength(12);
    expect(TRAMPAS_DEMO.every((t) => ZONAS_DEMO.some((z) => z.id === t.zona_id))).toBe(true);
  });

  it('una inspección de demostración nunca llega al servidor, aunque el modo ya esté apagado', async () => {
    expect((await inspeccion(TRAMPAS_DEMO[0].objeto_id)).status).toBe(201);
    expect((await fallo(inspeccion(TRAMPA_QUE_RECHAZA)))?.status).toBe(422);
  });

  it('una inspección real sí se envía con los datos de demostración encendidos', async () => {
    await demo.poner('datos', true);
    const respuesta = inspeccion('6b918814-00b9-4682-9f3b-d65f42f6140b');
    await vi.waitFor(() => servidor.expectOne('/api/inspecciones').flush({}, { status: 201, statusText: 'ok' }));
    expect((await respuesta).status).toBe(201);
  });

  it('sin señal simulada falla como sin red, pero deja entrar y salir de la sesión', async () => {
    await demo.poner('sinSenal', true);
    expect((await fallo(firstValueFrom(http.get('/api/trampas'))))?.status).toBe(0);
    expect((await fallo(inspeccion(TRAMPAS_DEMO[0].objeto_id)))?.status).toBe(0);

    http.post('/api/auth/login', {}).subscribe();
    servidor.expectOne('/api/auth/login').flush({});
    http.get('https://ejemplo.org/otra').subscribe();
    servidor.expectOne('https://ejemplo.org/otra').flush({});
  });

  it('la ruta de demostración ya está en el teléfono: se ve aunque se simule que no hay señal', async () => {
    await demo.poner('datos', true);
    await demo.poner('sinSenal', true);
    expect(await firstValueFrom(http.get('/api/trampas'))).toEqual(TRAMPAS_DEMO);
  });
});
