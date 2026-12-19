/** Separación mínima, en pixeles, para que dos marcadores con su nombre no se tapen. */
const ANCHO = 64;
const ALTO = 48;

export interface Punto {
  id: string;
  x: number;
  y: number;
}

export interface Colocado {
  /** Más de uno: es un grupo. */
  ids: string[];
  x: number;
  y: number;
}

/** De lejos junta los que se encimarían; de cerca (`separar`) los abre en círculo. */
export function disponer(puntos: readonly Punto[], separar: boolean): Colocado[] {
  const grupos: { miembros: Punto[]; x: number; y: number }[] = [];
  for (const p of puntos) {
    const g = grupos.find((g) => Math.abs(g.x - p.x) < ANCHO && Math.abs(g.y - p.y) < ALTO);
    if (!g) {
      grupos.push({ miembros: [p], x: p.x, y: p.y });
      continue;
    }
    g.miembros.push(p);
    g.x += (p.x - g.x) / g.miembros.length;
    g.y += (p.y - g.y) / g.miembros.length;
  }
  return grupos.flatMap(({ miembros, x, y }) => {
    const n = miembros.length;
    if (!separar || n === 1) return [{ ids: miembros.map((m) => m.id), x, y }];
    // La cuerda entre vecinos llega a 82 px: basta para el ancho o el alto de una etiqueta
    const radio = 41 / Math.sin(Math.PI / n);
    return miembros.map((m, i) => {
      const angulo = Math.PI + (2 * Math.PI * i) / n;
      return { ids: [m.id], x: x + radio * Math.cos(angulo), y: y + radio * Math.sin(angulo) };
    });
  });
}
