/** Utilidad solo para pruebas: un `fetch` falso que responde con un flujo SSE controlado a mano. */
export function servidorSSE() {
  const servidor = {
    responder: 200,
    conexiones: [] as {
      url: string;
      cabeceras: Record<string, string>;
      signal: AbortSignal;
      enviar(texto: string): void;
      terminar(): void;
      cancelado(): boolean;
    }[],
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    let control!: ReadableStreamDefaultController<Uint8Array>;
    let cancelado = false;
    const cuerpo = new ReadableStream<Uint8Array>({
      start: (c) => void (control = c),
      cancel: () => void (cancelado = true),
    });
    servidor.conexiones.push({
      url,
      cabeceras: init.headers as Record<string, string>,
      signal: init.signal!,
      enviar: (texto) => control.enqueue(new TextEncoder().encode(texto)),
      terminar: () => control.close(),
      cancelado: () => cancelado,
    });
    return Promise.resolve(new Response(servidor.responder === 200 ? cuerpo : null, { status: servidor.responder }));
  });
  return servidor;
}
