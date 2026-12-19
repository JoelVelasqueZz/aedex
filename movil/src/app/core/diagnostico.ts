/** Datos para pedir ayuda. Sin correos, tokens ni ubicaciones. */
export interface Estado {
  version: string;
  plataforma: string;
  conectado: boolean;
  pendientes: number;
  rechazadas: number;
  ultimoEnvio: number | null;
}

const dos = (n: number) => String(n).padStart(2, '0');

function cuando(instante: number | null): string {
  if (instante === null) return 'Aún ninguno';
  const f = new Date(instante);
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)} ${dos(f.getHours())}:${dos(f.getMinutes())}`;
}

export function filasDiagnostico(e: Estado): { nombre: string; valor: string }[] {
  return [
    { nombre: 'Versión', valor: e.version },
    { nombre: 'Plataforma', valor: e.plataforma === 'web' ? 'Navegador' : 'Android' },
    { nombre: 'Conexión', valor: e.conectado ? 'Con señal' : 'Sin señal' },
    { nombre: 'Por enviar', valor: String(e.pendientes) },
    { nombre: 'Rechazados', valor: String(e.rechazadas) },
    { nombre: 'Último envío', valor: cuando(e.ultimoEnvio) },
  ];
}
