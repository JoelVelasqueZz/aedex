import { randomUUID } from 'node:crypto';
import { arrancar, Entorno, token } from './apoyo';
import { contarPaginas, leerPdf } from './leer-pdf';

jest.setTimeout(240_000);

describe('PDF de etiquetas (e2e)', () => {
  let e: Entorno;
  const pdf = (ruta: string, rol = 'SUPERVISOR') =>
    e.http().get(`/api/objetos/${ruta}/qr.pdf`).set('Authorization', token(rol)).buffer(true)
      .parse((res, listo) => {
        const partes: Buffer[] = [];
        res.on('data', (b: Buffer) => partes.push(b));
        res.on('end', () => listo(null, Buffer.concat(partes)));
      });
  const lote = async (cantidad: number, nota?: string) =>
    (await e.http().post('/api/objetos/lotes').set('Authorization', token('ADMIN')).send({ id: randomUUID(), cantidad, nota }).expect(201)).body;
  const retirar = (id: string) =>
    e.http().patch(`/api/objetos/${id}`).set('Authorization', token('ADMIN')).send({ estado: 'RETIRADO' }).expect(200);

  beforeAll(async () => {
    e = await arrancar();
  });
  afterAll(() => e?.cerrar());

  it('la hoja del lote trae el QR de cada trampa, en el orden de su código', async () => {
    const l = await lote(14, 'Prueba');
    const r = await pdf(`lotes/${l.id}`).expect(200);

    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['content-disposition']).toBe(`attachment; filename="aedex-qr-lote-${l.id.slice(0, 8)}.pdf"`);
    expect(contarPaginas(r.body)).toBe(2);
    expect(leerPdf(r.body).flatMap((p) => p.qr)).toEqual(l.trampas.map((t: any) => e.firma.url(t.id)));
  });

  it('una retirada no se vuelve a imprimir', async () => {
    const l = await lote(2);
    await retirar(l.trampas[0].id);
    const r = await pdf(`lotes/${l.id}`).expect(200);
    expect(leerPdf(r.body).flatMap((p) => p.qr)).toEqual([e.firma.url(l.trampas[1].id)]);
    await retirar(l.trampas[1].id);
    await pdf(`lotes/${l.id}`).expect(409);
  });

  it('reimprimir una da el mismo QR', async () => {
    const [t] = (await lote(1)).trampas;
    const r = await pdf(t.id).expect(200);
    expect(r.headers['content-disposition']).toBe(`attachment; filename="aedex-qr-${t.nombre}.pdf"`);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(leerPdf(r.body).flatMap((p) => p.qr)).toEqual([e.firma.url(t.id)]);
  });

  it('un nombre con caracteres raros no rompe la cabecera', async () => {
    const [t] = (await lote(1)).trampas;
    await e.http().patch(`/api/objetos/${t.id}`).set('Authorization', token('ADMIN')).send({ nombre: 'Ñ "x"\r\nB: 1' }).expect(200);
    const r = await pdf(t.id).expect(200);
    expect(r.headers['content-disposition']).toMatch(/^attachment; filename="aedex-qr-[A-Za-z0-9_-]+\.pdf"$/);
  });

  it('no imprime una retirada ni una sin QR activo', async () => {
    const [a, b] = (await lote(2)).trampas;
    await retirar(a.id);
    await pdf(a.id).expect(409);
    await e.ds.query('UPDATE etiqueta SET activa = false WHERE objeto_id = $1', [b.id]);
    await pdf(b.id).expect(409);
  });

  it('lo que no existe es 404', async () => {
    await pdf(randomUUID()).expect(404);
    await pdf(`lotes/${randomUUID()}`).expect(404);
  });

  it('solo supervisión y administración', async () => {
    const l = await lote(1);
    for (const ruta of [`lotes/${l.id}`, l.trampas[0].id]) {
      await e.http().get(`/api/objetos/${ruta}/qr.pdf`).expect(401);
      await pdf(ruta, 'TECNICO').expect(403);
      await pdf(ruta, 'CIUDADANO').expect(403);
    }
  });
});
